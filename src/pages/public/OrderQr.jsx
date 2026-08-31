import { useEffect, useState, useCallback } from 'react'
import { useParams } from 'react-router-dom'
import QRCode from 'react-qr-code'
import { fetchOrderByToken } from '../../features/cart/checkoutApi'
import { getStoreChannel, REALTIME_EVENTS } from '../../lib/realtime'

function formatRupiah(value) {
  return Number(value || 0).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

// QR pickup cuma berlaku 1x24 jam sejak order dibuat (permintaan owner).
// Dihitung dari `created_at` (bukan kolom baru) supaya tidak perlu ubah
// skema DB -- lihat catatan sama di features/orders/ordersApi.js yang jadi
// penjaga sesungguhnya di sisi server saat kasir scan.
const QR_VALID_MS = 24 * 60 * 60 * 1000

const STATUS_LABEL = {
  pending: 'Menunggu Pembayaran',
  paid: 'Sudah Dibayar — Siap Diambil',
  completed: 'Sudah Diambil',
  cancelled: 'Dibatalkan',
}

export default function OrderQr() {
  const { orderToken } = useParams()
  const [state, setState] = useState({ loading: true, error: '', order: null, items: [] })
  // Tick berkala supaya status "kadaluarsa" (1x24 jam) bisa muncul otomatis
  // kalau customer membiarkan tab ini terbuka sampai lewat waktu, tanpa
  // perlu reload manual.
  const [now, setNow] = useState(() => Date.now())

  const load = useCallback(async () => {
    try {
      const result = await fetchOrderByToken(orderToken)
      setState({ loading: false, error: '', order: result.order, items: result.items })
    } catch (err) {
      setState({ loading: false, error: err.message, order: null, items: [] })
    }
  }, [orderToken])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  // Dengarkan 2 event realtime selama order masih mungkin berubah statusnya:
  // - payment_success (Modul 6/7): 'pending' -> 'paid', begitu webhook Midtrans konfirmasi.
  // - order_completed (fitur baru): 'paid' -> 'completed', begitu kasir scan QR ini.
  // Keduanya bikin halaman refresh data otomatis TANPA customer reload manual.
  useEffect(() => {
    const status = state.order?.status
    if (status !== 'pending' && status !== 'paid') return undefined
    const orderId = state.order.id
    const channel = getStoreChannel()
    channel
      .on('broadcast', { event: REALTIME_EVENTS.PAYMENT_SUCCESS }, ({ payload }) => {
        // Channel ini dipakai bersama semua transaksi (single-counter
        // assumption, ARCHITECTURE.md §0.1) — cuma refresh kalau event-nya
        // memang untuk order milik halaman ini.
        if (payload?.order_id === orderId) load()
      })
      .on('broadcast', { event: REALTIME_EVENTS.ORDER_COMPLETED }, ({ payload }) => {
        if (payload?.order_id === orderId) load()
      })
      .subscribe()
    return () => channel.unsubscribe()
  }, [state.order, load])

  if (state.loading) {
    return <div className="min-h-screen flex items-center justify-center text-ink-600">Memuat…</div>
  }

  if (state.error || !state.order) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6 text-center">
        <p className="text-ink-900">{state.error || 'Order tidak ditemukan.'}</p>
      </div>
    )
  }

  const { order, items } = state
  const isExpired = order.status === 'paid' && now - new Date(order.created_at).getTime() > QR_VALID_MS
  // QR cuma ditampilkan kalau masih 'paid', belum pernah diambil, & belum
  // lewat masa berlaku. Begitu 'completed' (sudah discan) atau kadaluarsa,
  // QR-nya hilang dan diganti notifikasi yang sesuai.
  const showQr = order.status === 'paid' && !order.sudah_diambil && !isExpired
  const badgeLabel = isExpired ? 'Kadaluarsa' : STATUS_LABEL[order.status] || order.status

  return (
    <div className="min-h-screen bg-surface-soft px-4 py-10 sm:py-16">
      <div className="max-w-md mx-auto">
        <div className="glass rounded-3xl p-6 sm:p-8 text-center">
          <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-gradient-brand text-white mb-4">
            {badgeLabel}
          </span>

          <h1 className="text-lg font-bold text-ink-900 mb-1">Terima kasih, {order.nama_customer}!</h1>

          {order.status === 'completed' ? (
            <p className="text-sm text-ink-600 mb-6">
              QR ini sudah di-scan kasir dan pesanan sudah diambil. Terima kasih sudah berbelanja!
            </p>
          ) : isExpired ? (
            <p className="text-sm text-ink-600 mb-6">
              QR ini sudah lewat masa berlaku 1x24 jam sejak pesanan dibuat dan tidak bisa dipakai lagi.
              Silakan hubungi toko kalau pesanan belum kamu ambil.
            </p>
          ) : (
            <p className="text-sm text-ink-600 mb-6">
              {showQr
                ? 'Tunjukkan QR ini ke kasir saat mengambil pesanan.'
                : 'Selesaikan pembayaran untuk mendapatkan QR pengambilan.'}
            </p>
          )}

          {showQr && (
            <div className="bg-white rounded-2xl p-4 inline-block mb-6">
              <QRCode value={`${window.location.origin}/order/${order.order_token}`} size={180} />
            </div>
          )}

          <div className="text-left border-t border-ink-900/10 pt-4 space-y-1.5 text-sm">
            {items.map((it, i) => (
              <div key={i} className="flex justify-between text-ink-600">
                <span>
                  {it.qty}× {it.nama_produk}
                  {it.rasa ? ` (${it.rasa})` : ''}
                </span>
                <span>{formatRupiah(it.subtotal)}</span>
              </div>
            ))}
            {order.diskon > 0 && (
              <div className="flex justify-between text-brand-red-600">
                <span>Diskon Voucher</span>
                <span>-{formatRupiah(order.diskon)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-ink-900 pt-1">
              <span>Total</span>
              <span>{formatRupiah(order.total)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
