import { useEffect, useState } from 'react'
import { useCartMirror, usePaymentEvents } from '../../hooks/useRealtimeCart'
import { loadDisplayQr, saveDisplayQr } from '../../features/cart/displayStateStorage'

function formatRupiah(value) {
  return Number(value || 0).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

function formatCountdown(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

const ICON_CHECK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8">
    <path d="M20 6 9 17l-5-5" />
  </svg>
)

const ICON_CLOSE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
)

// Route ini DIBUNGKUS RequireRole di App.jsx (butuh login kasir/admin).
// Awalnya sengaja tanpa login (lihat catatan lama di PRD.md §4.1), tapi
// diubah atas permintaan owner supaya orang luar tidak bisa buka /display
// sembarangan dan lihat data transaksi toko. Device kedua (layar customer)
// tinggal dibuka lewat tombol "Buka Customer Display" di /kasir (session
// browser tab itu yang login, bukan customer-nya).
export default function CustomerDisplay() {
  const { snapshot, connected } = useCartMirror()
  // Mulai dari cache localStorage (bukan null) supaya QR yang sedang
  // menunggu dibayar tidak ikut hilang saat /display di-reload/hard
  // reload -- QR yang sudah kadaluarsa otomatis TIDAK dipulihkan (lihat
  // displayStateStorage.js). Efek di bawah (setelah usePaymentEvents)
  // yang menjaga cache ini tetap sinkron setiap kali `qr` berubah.
  const [qr, setQr] = useState(() => loadDisplayQr()) // { qr_url, total, order_id, expires_at } | null
  const [showSuccess, setShowSuccess] = useState(false)
  const [lastPaidTotal, setLastPaidTotal] = useState(0)
  const [showExpired, setShowExpired] = useState(false)
  // Kasir membatalkan transaksi QRIS secara manual (tombol "Batalkan
  // Pembayaran" di popup /kasir) -- beda dari showExpired (otomatis 15
  // menit). Tampil 3 detik lalu balik ke tampilan awal (permintaan owner).
  const [showCancelled, setShowCancelled] = useState(false)
  // Sisa waktu QRIS (ms) -- dihitung ulang tiap detik dari `qr.expires_at`
  // yang dikirim kasir (Dashboard.jsx), supaya /display juga bisa
  // menampilkan countdown, bukan cuma menunggu sinyal qr_expired.
  const [remainingMs, setRemainingMs] = useState(null)

  usePaymentEvents({
    onQrReady: (payload) => {
      setQr(payload)
      setShowExpired(false)
    },
    onPaymentSuccess: () => {
      // Ambil total dari QR yang lagi tampil (sebelum di-null-kan) supaya
      // pesan konfirmasi tetap bisa nunjukin nominal yang barusan dibayar.
      setLastPaidTotal(qr?.total ?? 0)
      setQr(null)
      setShowExpired(false)
      setShowSuccess(true)
      // Kembali ke tampilan "menunggu pesanan" otomatis setelah 5 detik,
      // supaya display siap dipakai transaksi berikutnya tanpa perlu di-refresh.
      setTimeout(() => setShowSuccess(false), 5000)
    },
    // QRIS cuma berlaku 15 menit (permintaan owner) -- begitu kasir
    // (Dashboard.jsx) broadcast qr_expired, bersihkan QR di sini juga &
    // tampilkan pesan kadaluarsa sebentar sebelum kembali ke layar kosong.
    onQrExpired: (payload) => {
      if (qr && payload?.order_id && payload.order_id !== qr.order_id) return
      setQr(null)
      setShowExpired(true)
      setTimeout(() => setShowExpired(false), 5000)
    },
    // Kasir batalkan manual dari popup pembayaran -- hapus QR seketika &
    // tampilkan pesan "Pembayaran Dibatalkan" selama 3 detik, baru kembali
    // ke tampilan menunggu pesanan (permintaan owner).
    onPaymentCancelled: (payload) => {
      if (qr && payload?.order_id && payload.order_id !== qr.order_id) return
      setQr(null)
      setShowExpired(false)
      setShowCancelled(true)
      setTimeout(() => setShowCancelled(false), 3000)
    },
  })

  // Countdown lokal berdasarkan qr.expires_at -- jaga-jaga kalau broadcast
  // qr_expired dari kasir telat/hilang (mis. koneksi sempat putus), display
  // tetap bisa menyembunyikan QR sendiri begitu waktunya habis.
  useEffect(() => {
    if (!qr?.expires_at) {
      setRemainingMs(null)
      return undefined
    }
    const tick = () => {
      const remaining = qr.expires_at - Date.now()
      if (remaining <= 0) {
        setQr(null)
        setShowExpired(true)
        setTimeout(() => setShowExpired(false), 5000)
        return
      }
      setRemainingMs(remaining)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [qr])

  // Jaga localStorage tetap sinkron dengan `qr` -- baik saat diisi
  // (onQrReady) maupun saat dikosongkan (success/expired/cancelled, atau
  // countdown lokal di bawah yang habis sendiri). Jadi kalau /display
  // di-reload persis di tengah QR sedang tampil, QR yang sama muncul lagi
  // tanpa perlu menunggu broadcast baru dari kasir.
  useEffect(() => {
    saveDisplayQr(qr)
  }, [qr])

  const items = snapshot?.items || []
  const hasItems = items.length > 0

  return (
    <div className="min-h-screen flex flex-col items-center p-4 py-6 md:p-8 relative overflow-hidden">
      {/* Aksen dekoratif — ringan, senada dengan Login & Home */}
      <div className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full bg-brand-yellow-400/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-white/10 blur-3xl" />

      <div className="w-full max-w-2xl flex-1 flex flex-col relative">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-brand flex items-center justify-center shadow-lg shadow-black/20">
              <span className="text-base">🍗</span>
            </div>
            <h1 className="font-display text-2xl text-white">Pesanan Anda</h1>
          </div>
          <span
            className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full font-medium transition-colors ${
              connected ? 'bg-brand-yellow-400/30 text-white' : 'bg-white/15 text-white/70'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-brand-yellow-300' : 'bg-white/50'}`} />
            {connected ? 'Terhubung' : 'Menghubungkan...'}
          </span>
        </div>

        {showSuccess && (
          <div className="glass rounded-3xl p-8 mb-4 text-white text-center flex-1 flex flex-col items-center justify-center animate-scale-in">
            <div className="w-20 h-20 rounded-full bg-emerald-500 flex items-center justify-center mb-5 animate-pop">
              {ICON_CHECK}
            </div>
            <p className="font-display text-3xl mb-1.5">Pembayaran Berhasil!</p>
            <p className="text-white/80 mb-4">Terima kasih, pesanan kamu sedang disiapkan.</p>
            <p className="text-2xl font-semibold font-display">{formatRupiah(lastPaidTotal)}</p>
          </div>
        )}

        {!showSuccess && qr && (
          <div className="glass rounded-3xl p-6 md:p-8 mb-4 text-white text-center flex-1 flex flex-col items-center justify-center animate-scale-in">
            <p className="font-medium mb-4">Scan QRIS ini untuk membayar</p>
            <div className="rounded-2xl bg-white p-3 animate-glow-pulse">
              <img
                src={qr.qr_url} alt="Kode QRIS"
                className="w-56 h-56 md:w-64 md:h-64 rounded-xl"
              />
            </div>
            <p className="mt-5 text-2xl font-semibold font-display">{formatRupiah(qr.total)}</p>
            <p className="text-sm text-white/70 mt-1.5 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-yellow-300 animate-pulse" />
              Menunggu pembayaran...
            </p>
            {remainingMs != null && (
              <p className="text-xs text-brand-yellow-300 font-medium mt-2">
                Kode kadaluarsa dalam {formatCountdown(remainingMs)}
              </p>
            )}
          </div>
        )}

        {!showSuccess && !qr && showExpired && (
          <div className="glass rounded-3xl p-8 mb-4 text-white text-center flex-1 flex flex-col items-center justify-center animate-scale-in">
            <div className="w-20 h-20 rounded-full bg-brand-red-500 flex items-center justify-center mb-5 animate-pop">
              {ICON_CLOSE}
            </div>
            <p className="font-display text-2xl mb-1.5">QRIS Kadaluarsa</p>
            <p className="text-white/80">15 menit sudah lewat. Kasir perlu mengulang transaksi pembayaran.</p>
          </div>
        )}

        {!showSuccess && !qr && !showExpired && showCancelled && (
          <div className="glass rounded-3xl p-8 mb-4 text-white text-center flex-1 flex flex-col items-center justify-center animate-scale-in">
            <div className="w-20 h-20 rounded-full bg-brand-red-500 flex items-center justify-center mb-5 animate-pop">
              {ICON_CLOSE}
            </div>
            <p className="font-display text-2xl mb-1.5">Pembayaran Dibatalkan</p>
            <p className="text-white/80">Kasir membatalkan transaksi ini.</p>
          </div>
        )}

        {!showSuccess && !qr && !showExpired && !showCancelled && (
          <div className="glass rounded-3xl p-6 flex-1 flex flex-col text-white">
            {!hasItems && (
              <div className="flex-1 flex flex-col items-center justify-center text-white/70 text-center py-16 gap-3">
                <span className="text-4xl animate-float-slow">🍗</span>
                <p>{connected ? 'Menunggu kasir menambahkan pesanan...' : 'Menghubungkan ke kasir...'}</p>
              </div>
            )}

            {hasItems && (
              <div className="flex-1 space-y-3 overflow-y-auto">
                {items.map((it) => (
                  <div key={it.key} className="flex items-center justify-between gap-3 bg-white/10 rounded-xl px-3.5 py-2.5 border border-white/10">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{it.nama}</p>
                      <p className="text-sm text-white/70">{it.rasa} · x{it.qty}</p>
                    </div>
                    <p className="font-medium shrink-0">{formatRupiah(it.harga_satuan * it.qty)}</p>
                  </div>
                ))}
              </div>
            )}

            {hasItems && (
              <div className="pt-4 mt-4 border-t border-white/20 space-y-1.5">
                <div className="flex justify-between text-white/80 text-sm">
                  <span>Subtotal</span>
                  <span>{formatRupiah(snapshot.subtotal)}</span>
                </div>
                {snapshot.diskon > 0 && (
                  <div className="flex justify-between text-brand-yellow-300 text-sm font-medium">
                    <span>Diskon{snapshot.voucher ? ` (${snapshot.voucher.code})` : ''}</span>
                    <span>-{formatRupiah(snapshot.diskon)}</span>
                  </div>
                )}
                <div className="flex justify-between text-2xl font-semibold pt-2 font-display">
                  <span>Total</span>
                  <span>{formatRupiah(snapshot.total)}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
