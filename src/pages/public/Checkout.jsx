import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePublicCart } from '../../features/cart/usePublicCart'
import { publicCheckout } from '../../features/cart/checkoutApi'
import { loadSnapJs } from '../../features/cart/loadSnap'

function formatRupiah(value) {
  return Number(value || 0).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

export default function Checkout() {
  const navigate = useNavigate()
  const cart = usePublicCart()
  const { items, subtotal, voucher, diskon, total, clearCart } = cart

  const [namaCustomer, setNamaCustomer] = useState('')
  const [noTelp, setNoTelp] = useState('')
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (items.length === 0) return
    setSubmitting(true)
    setError('')
    try {
      // Muat Snap.js dulu sebelum request checkout, supaya kalau client key
      // belum diset kita gagal cepat sebelum bikin order di server.
      const snap = await loadSnapJs()

      const result = await publicCheckout({
        items,
        namaCustomer,
        noTelp,
        email,
        voucherCode: voucher?.code,
      })

      const orderToken = result.order.order_token

      snap.pay(result.snap_token, {
        onSuccess: () => {
          clearCart()
          navigate(`/order/${orderToken}`)
        },
        // Pending (mis. nunggu scan QRIS) & close popup tanpa selesai tetap
        // diarahkan ke halaman order — status sungguhan tetap dikonfirmasi
        // oleh webhook, halaman order akan tampilkan status "menunggu
        // pembayaran" kalau memang belum 'paid'.
        onPending: () => {
          clearCart()
          navigate(`/order/${orderToken}`)
        },
        onError: () => {
          setError('Pembayaran gagal diproses. Silakan coba lagi.')
        },
        onClose: () => {
          navigate(`/order/${orderToken}`)
        },
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (items.length === 0) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-ink-900">Keranjangmu masih kosong.</p>
        <button onClick={() => navigate('/')} className="btn-brand px-6 py-2.5 rounded-xl">
          Kembali ke Menu
        </button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-surface-soft px-4 py-10 sm:py-16">
      <div className="max-w-xl mx-auto">
        <button onClick={() => navigate(-1)} className="text-sm text-ink-600 hover:text-ink-900 mb-4">
          ← Kembali
        </button>

        <div className="glass rounded-3xl p-6 sm:p-8">
          <h1 className="text-xl font-bold text-ink-900 mb-1">Checkout</h1>
          <p className="text-sm text-ink-600 mb-6">Isi data diri untuk pre-order, lalu lanjut ke pembayaran.</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-ink-900 mb-1.5">Nama Lengkap</label>
              <input
                type="text"
                required
                value={namaCustomer}
                onChange={(e) => setNamaCustomer(e.target.value)}
                className="field-input w-full"
                placeholder="Nama kamu"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-900 mb-1.5">No. Telepon</label>
              <input
                type="tel"
                required
                value={noTelp}
                onChange={(e) => setNoTelp(e.target.value)}
                className="field-input w-full"
                placeholder="08xxxxxxxxxx"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-900 mb-1.5">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field-input w-full"
                placeholder="Untuk kirim link QR pengambilan"
              />
            </div>

            <div className="border-t border-ink-900/10 pt-4 space-y-1.5 text-sm">
              <div className="flex justify-between text-ink-600">
                <span>Subtotal</span>
                <span>{formatRupiah(subtotal)}</span>
              </div>
              {voucher && (
                <div className="flex justify-between text-brand-red-600">
                  <span>Voucher ({voucher.code})</span>
                  <span>-{formatRupiah(diskon)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-ink-900 pt-1">
                <span>Total</span>
                <span>{formatRupiah(total)}</span>
              </div>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <button type="submit" disabled={submitting} className="btn-brand w-full py-3 rounded-xl mt-2">
              {submitting ? 'Memproses…' : `Bayar ${formatRupiah(total)}`}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
