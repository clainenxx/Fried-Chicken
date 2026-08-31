import { useEffect, useRef, useState } from 'react'

const LINKS = [
  { href: '#beranda', label: 'Beranda' },
  { href: '#menu', label: 'Menu' },
  { href: '#tentang', label: 'Tentang' },
  { href: '#kontak', label: 'Kontak' },
]

export default function Navbar({ cartCount = 0, onCartClick }) {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const sentinelRef = useRef(null)

  // Pakai IntersectionObserver, BUKAN listener `scroll` biasa. Listener
  // scroll biasa memicu re-render React di setiap pixel scroll (puluhan
  // kali/detik) — itu penyebab utama scroll terasa berat di HP.
  // IntersectionObserver hanya memicu callback saat sentinel benar-benar
  // melewati batas, jadi cuma re-render 1x saat kondisi berubah.
  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => setScrolled(!entry.isIntersecting),
      { rootMargin: '-1px 0px 0px 0px', threshold: 0 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  function handleNavClick(e, href) {
    e.preventDefault()
    setMobileOpen(false)
    const el = document.querySelector(href)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <header
      className={`sticky top-0 z-50 transition-shadow duration-300 ${
        scrolled ? 'shadow-[0_8px_24px_rgba(156,17,26,0.16)]' : 'shadow-none'
      }`}
    >
      {/* Sentinel 1px, taruh sebelum navbar — dipantau IntersectionObserver di atas */}
      <div ref={sentinelRef} className="absolute -top-px h-px w-full" aria-hidden="true" />
      <div
        className={`glass-nav mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-2xl px-4 transition-all duration-300 sm:px-6 ${
          scrolled ? 'py-2' : 'py-3'
        }`}
      >
        <a
          href="#beranda"
          onClick={(e) => handleNavClick(e, '#beranda')}
          className="flex items-center gap-2 shrink-0"
        >
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-brand text-lg font-display text-white shadow-sm">
            🍗
          </span>
          <span className="font-display text-lg text-white tracking-tight sm:text-xl">
            AyamKu
          </span>
        </a>

        <nav className="hidden md:flex items-center gap-1">
          {LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleNavClick(e, link.href)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-white/85 transition-colors hover:bg-white/15 hover:text-white"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <a
            href="#menu"
            onClick={(e) => handleNavClick(e, '#menu')}
            className="hidden sm:inline-flex items-center rounded-xl bg-white text-brand-red-600 hover:bg-brand-yellow-300 hover:text-ink-900 transition-colors font-semibold text-sm px-4 py-2 shadow-sm"
          >
            Order Sekarang
          </a>

          <button
            onClick={onCartClick}
            aria-label="Buka keranjang"
            className="relative grid h-10 w-10 place-items-center rounded-xl bg-white/15 text-white transition-colors hover:bg-white/25"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="9" cy="21" r="1" />
              <circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-brand-yellow-500 px-1 text-[11px] font-bold text-ink-900 animate-pop">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Buka menu"
            className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 text-white transition-colors hover:bg-white/25 md:hidden"
          >
            {mobileOpen ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
            )}
          </button>
        </div>
      </div>

      <div
        className={`mx-auto max-w-6xl overflow-hidden transition-all duration-300 md:hidden ${
          mobileOpen ? 'mt-2 max-h-64 opacity-100' : 'max-h-0 opacity-0'
        }`}
      >
        <div className="glass-nav flex flex-col gap-1 rounded-2xl p-3 mx-4 sm:mx-6">
          {LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleNavClick(e, link.href)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-white/90 hover:bg-white/15"
            >
              {link.label}
            </a>
          ))}
        </div>
      </div>
    </header>
  )
}
