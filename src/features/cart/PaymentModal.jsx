import { useEffect, useState } from 'react'
import { checkout } from './checkoutApi'

function formatCountdown(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

function formatRupiah(value) {
  return Number(value || 0).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

const ICON_CASH = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
    <rect x="2.5" y="6" width="19" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" />
    <path d="M6 6v.01M18 18v-.01" />
  </svg>
)

const ICON_QRIS = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
    <rect x="3" y="3" width="7" height="7" rx="1.2" /><rect x="14" y="3" width="7" height="7" rx="1.2" />
    <rect x="3" y="14" width="7" height="7" rx="1.2" />
    <path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20v.01" />
  </svg>
)

const ICON_CHECK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7">
    <path d="M20 6 9 17l-5-5" />
  </svg>
)

const ICON_ERROR = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
)

// step: 'choose' -> 'processing' -> 'waiting_qris' -> 'done' | 'expired' | 'error'
//
// `initialWaiting` ({ orderId, total, expiresAt }): dipakai Dashboard.jsx
// buat memulihkan popup ini LANGSUNG ke step 'waiting_qris' begitu kasir
// reload/hard reload halaman di tengah transaksi QRIS yang masih menunggu
// (permintaan owner) -- tanpa ini, popup akan "amnesia" dan kembali ke
// 'choose' padahal transaksi & QR di /display masih berjalan.
//
// Selama step 'waiting_qris', popup ini SENGAJA tidak punya tombol tutup
// biasa -- kasir cuma bisa menunggu sampai pembayaran sukses/kadaluarsa,
// atau membatalkan transaksi lewat `onCancelPayment` (baru setelah itu
// popup boleh ditutup).
export default function PaymentModal({ cart, onBroadcastQr, onDone, onClose, initialWaiting, onCancelPayment }) {
  const [step, setStep] = useState(initialWaiting ? 'waiting_qris' : 'choose')
  const [error, setError] = useState('')
  // QRIS cuma berlaku 15 menit (permintaan owner, lihat kasir-checkout &
  // Dashboard.jsx). expiresAt dipakai buat countdown UI di modal ini --
  // broadcast qr_expired ke /display ditangani terpisah di Dashboard.jsx
  // (timer di sana tetap jalan walau modal ini ditutup kasir).
  const [expiresAt, setExpiresAt] = useState(initialWaiting?.expiresAt ?? null)
  const [remainingMs, setRemainingMs] = useState(null)
  // Order id transaksi QRIS yang sedang berjalan -- dipakai tombol
  // "Batalkan Pembayaran". Total dipisah dari `cart.total` supaya tetap
  // benar walau cart sudah kosong lagi (mis. setelah reload).
  const [pendingOrderId, setPendingOrderId] = useState(initialWaiting?.orderId ?? null)
  const [qrTotal, setQrTotal] = useState(initialWaiting?.total ?? null)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')

  useEffect(() => {
    if (step !== 'waiting_qris' || !expiresAt) return undefined
    const tick = () => {
      const remaining = expiresAt - Date.now()
      if (remaining <= 0) {
        setStep('expired')
        return
      }
      setRemainingMs(remaining)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [step, expiresAt])

  async function handlePay(metode) {
    setStep('processing')
    setError('')
    try {
      const result = await checkout({
        items: cart.items,
        metode,
        voucherCode: cart.voucher?.code,
      })

      if (metode === 'cash') {
        setStep('done')
        onDone()
        return
      }

      // QRIS: kirim QR ke Customer Display (bukan ditampilkan di layar
      // kasir sendiri — sesuai PRD.md §4.1). Kasir menunggu event
      // payment_success dari webhook (ditangani di komponen parent).
      const qrExpiresAt = result.expires_at || Date.now() + 15 * 60 * 1000
      onBroadcastQr({ qr_url: result.qr_url, total: cart.total, order_id: result.order.id, expires_at: qrExpiresAt })
      setExpiresAt(qrExpiresAt)
      setPendingOrderId(result.order.id)
      setQrTotal(cart.total)
      setStep('waiting_qris')
    } catch (err) {
      setError(err.message)
      setStep('error')
    }
  }

  function handleRetryAfterExpired() {
    setExpiresAt(null)
    setRemainingMs(null)
    setPendingOrderId(null)
    setQrTotal(null)
    setStep('choose')
  }

  // Batalkan transaksi QRIS yang masih menunggu. `onCancelPayment` (dari
  // Dashboard.jsx) yang mengurus update status order ke server, hentikan
  // timer kadaluarsa, broadcast `payment_cancelled` ke /display, dan bersihkan
  // localStorage -- popup ini cukup panggil lalu tutup begitu berhasil.
  // Kalau gagal (mis. ternyata baru saja dibayar duluan), popup TETAP
  // terbuka menunggu -- event payment_success dari webhook yang akan
  // menutupnya secara normal.
  async function handleCancel() {
    if (!pendingOrderId || !onCancelPayment) {
      onClose()
      return
    }
    setCancelling(true)
    setCancelError('')
    try {
      await onCancelPayment(pendingOrderId)
      onClose()
    } catch (err) {
      setCancelError(err.message)
    } finally {
      setCancelling(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-ink-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
      <div className="glass-light rounded-3xl p-6 w-full max-w-sm animate-scale-in">
        <h2 className="font-display text-lg text-ink-900 mb-1">Pembayaran</h2>
        <p className="text-sm text-ink-600 mb-5">
          Total tagihan <span className="font-semibold text-ink-900">{formatRupiah(qrTotal ?? cart.total)}</span>
        </p>

        {step === 'choose' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => handlePay('cash')} className="pay-option">
                <span className="w-11 h-11 rounded-xl bg-ink-900 text-white flex items-center justify-center">
                  {ICON_CASH}
                </span>
                <span className="text-sm font-medium text-ink-900">Cash</span>
              </button>
              <button onClick={() => handlePay('qris')} className="pay-option">
                <span className="w-11 h-11 rounded-xl bg-gradient-brand text-white flex items-center justify-center">
                  {ICON_QRIS}
                </span>
                <span className="text-sm font-medium text-ink-900">QRIS</span>
              </button>
            </div>
            <button onClick={onClose} className="btn-ghost w-full text-sm">
              Batal
            </button>
          </div>
        )}

        {step === 'processing' && (
          <div className="flex flex-col items-center gap-3 py-6">
            <span className="w-8 h-8 border-[3px] border-brand-red-500/25 border-t-brand-red-500 rounded-full animate-spin-slow" />
            <p className="text-sm text-ink-600">Memproses transaksi...</p>
          </div>
        )}

        {step === 'waiting_qris' && (
          <div className="text-center py-2">
            <div className="w-14 h-14 rounded-2xl bg-brand-yellow-400/40 text-brand-red-600 flex items-center justify-center mx-auto mb-3 animate-glow-pulse">
              {ICON_QRIS}
            </div>
            <p className="text-sm text-ink-900 font-medium mb-1">Kode QR sudah tampil di Customer Display.</p>
            <p className="text-xs text-ink-600 mb-1">Arahkan customer untuk scan dari HP-nya. Layar ini akan otomatis lanjut setelah pembayaran terkonfirmasi.</p>
            {remainingMs != null && (
              <p className="text-xs text-brand-red-600 font-medium mb-3">
                Kadaluarsa dalam {formatCountdown(remainingMs)}
              </p>
            )}
            <p className="text-[11px] text-ink-500 mb-4">
              Popup ini tidak bisa ditutup selama menunggu pembayaran — batalkan transaksi dulu kalau customer batal bayar.
            </p>
            {cancelError && (
              <p className="text-xs text-brand-red-600 mb-3">{cancelError}</p>
            )}
            <button
              onClick={handleCancel}
              disabled={cancelling}
              className="btn-ghost w-full text-sm text-brand-red-600 disabled:opacity-60"
            >
              {cancelling ? 'Membatalkan...' : 'Batalkan Pembayaran'}
            </button>
          </div>
        )}

        {step === 'expired' && (
          <div className="text-center py-2">
            <span className="w-12 h-12 rounded-full bg-brand-red-100 text-brand-red-600 flex items-center justify-center mx-auto mb-3">
              {ICON_ERROR}
            </span>
            <p className="text-sm text-ink-900 font-medium mb-1">Waktu pembayaran QRIS habis.</p>
            <p className="text-xs text-ink-600 mb-4">
              15 menit sudah lewat dan transaksi ini otomatis dibatalkan. Silakan ulangi pembayaran dari awal.
            </p>
            <div className="space-y-2">
              <button onClick={handleRetryAfterExpired} className="btn-brand w-full">
                Ulangi Pembayaran
              </button>
              <button onClick={onClose} className="btn-ghost w-full text-sm">
                Tutup
              </button>
            </div>
          </div>
        )}

        {step === 'done' && (
          <div className="flex flex-col items-center gap-2 py-4 animate-pop">
            <span className="w-14 h-14 rounded-full bg-emerald-500 text-white flex items-center justify-center">
              {ICON_CHECK}
            </span>
            <p className="text-sm text-ink-900 font-medium">Pembayaran cash berhasil dicatat.</p>
          </div>
        )}

        {step === 'error' && (
          <div className="text-center py-2">
            <span className="w-12 h-12 rounded-full bg-brand-red-100 text-brand-red-600 flex items-center justify-center mx-auto mb-3">
              {ICON_ERROR}
            </span>
            <p className="text-sm text-brand-red-600 mb-4">Gagal: {error}</p>
            <button onClick={() => setStep('choose')} className="btn-ghost text-sm">
              Coba lagi
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
