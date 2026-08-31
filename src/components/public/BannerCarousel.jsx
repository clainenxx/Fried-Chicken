import { useCallback, useEffect, useRef, useState } from 'react'

const AUTOPLAY_MS = 5000

export default function BannerCarousel({ banners }) {
  const [index, setIndex] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [dragOffset, setDragOffset] = useState(0)
  const [trackWidth, setTrackWidth] = useState(0)
  const trackRef = useRef(null)
  const startXRef = useRef(0)
  const pausedRef = useRef(false)

  const count = banners.length

  const goTo = useCallback((i) => {
    if (count === 0) return
    setIndex(((i % count) + count) % count)
  }, [count])

  const next = useCallback(() => goTo(index + 1), [goTo, index])
  const prev = useCallback(() => goTo(index - 1), [goTo, index])

  // Autoplay setiap 5 detik, jeda saat user sedang drag / hover.
  useEffect(() => {
    if (count <= 1) return
    const timer = setInterval(() => {
      if (!pausedRef.current) setIndex((i) => (i + 1) % count)
    }, AUTOPLAY_MS)
    return () => clearInterval(timer)
  }, [count])

  function handlePointerDown(e) {
    if (count <= 1) return
    pausedRef.current = true
    setIsDragging(true)
    startXRef.current = e.clientX ?? e.touches?.[0]?.clientX ?? 0
    setTrackWidth(trackRef.current?.offsetWidth || 1)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  function handlePointerMove(e) {
    if (!isDragging) return
    const x = e.clientX ?? e.touches?.[0]?.clientX ?? 0
    setDragOffset(x - startXRef.current)
  }

  function endDrag() {
    if (!isDragging) return
    const threshold = trackWidth * 0.15
    if (dragOffset > threshold) prev()
    else if (dragOffset < -threshold) next()
    setIsDragging(false)
    setDragOffset(0)
    window.setTimeout(() => { pausedRef.current = false }, 300)
  }

  if (count === 0) {
    // Fallback hero saat belum ada banner aktif di database — sengaja TIDAK
    // return null, supaya anchor #beranda tetap ada buat navbar. Section
    // ini TRANSPARAN (tidak ada background sendiri) -- yang tampil adalah
    // gradient global di body (index.css), jadi tidak ada "sambungan"
    // warna yang keliatan flat/patah pas transisi ke section berikutnya.
    return (
      <section id="beranda" className="relative w-full overflow-hidden">
        <div className="mx-auto max-w-6xl px-4 py-14 text-center sm:px-6 sm:py-20">
          <span className="inline-block rounded-full bg-brand-yellow-400/30 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white/90">
            Selamat Datang
          </span>
          <h1 className="mt-3 font-display text-2xl text-white sm:text-4xl">
            Ayam Goreng Krispi, Fresh Setiap Hari
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-white/80 sm:text-base">
            Pesan online atau langsung datang ke toko — tinggal pilih yang paling praktis.
          </p>
        </div>
      </section>
    )
  }

  const dragPercent = trackWidth ? (dragOffset / trackWidth) * 100 : 0

  return (
    <section
      id="beranda"
      className="relative w-full overflow-hidden"
      onMouseEnter={() => { pausedRef.current = true }}
      onMouseLeave={() => { pausedRef.current = false }}
    >
      <div
        ref={trackRef}
        className={`relative flex w-full touch-pan-y select-none ${isDragging ? '' : 'transition-transform duration-500 ease-out'}`}
        style={{
          transform: `translateX(calc(${-index * 100}% + ${dragPercent}%))`,
          cursor: count > 1 ? 'grab' : 'default',
          aspectRatio: '4 / 1',
          maxHeight: '420px',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
        onPointerCancel={endDrag}
      >
        {banners.map((b) => (
          <div key={b.id} className="relative h-full w-full shrink-0 grow-0 basis-full">
            {b.link ? (
              <a href={b.link} target="_blank" rel="noreferrer" draggable={false}>
                <img
                  src={b.gambar_url}
                  alt={b.judul || 'Banner promo'}
                  draggable={false}
                  className="h-full w-full object-cover"
                />
              </a>
            ) : (
              <img
                src={b.gambar_url}
                alt={b.judul || 'Banner promo'}
                draggable={false}
                className="h-full w-full object-cover"
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" />
            {b.judul && (
              <div className="absolute bottom-5 left-5 right-5 sm:bottom-8 sm:left-8">
                <p className="max-w-md font-display text-xl text-white drop-shadow sm:text-3xl">
                  {b.judul}
                </p>
              </div>
            )}
          </div>
        ))}
      </div>

      {count > 1 && (
        <>
          {/* Arrow, hanya tampil di layar besar (laptop/desktop) */}
          <button
            onClick={prev}
            aria-label="Banner sebelumnya"
            className="hidden md:grid absolute left-4 top-1/2 -translate-y-1/2 h-10 w-10 place-items-center rounded-full glass text-white transition-transform hover:scale-110 active:scale-95"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
          </button>
          <button
            onClick={next}
            aria-label="Banner berikutnya"
            className="hidden md:grid absolute right-4 top-1/2 -translate-y-1/2 h-10 w-10 place-items-center rounded-full glass text-white transition-transform hover:scale-110 active:scale-95"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
          </button>

          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
            {banners.map((b, i) => (
              <button
                key={b.id}
                onClick={() => goTo(i)}
                aria-label={`Ke banner ${i + 1}`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i === index ? 'w-6 bg-white' : 'w-1.5 bg-white/50'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
