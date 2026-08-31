import { Fragment, useEffect, useState } from 'react'
import DateRangeFilter from '../../components/admin/DateRangeFilter'
import { useDateRangeFilter } from '../../hooks/useDateRangeFilter'
import { fetchOrderItems, fetchOrdersInRange, summarizeOrders } from '../../features/orders/reportsApi'

function formatRupiah(value) {
  return Number(value || 0).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

function formatWaktu(iso) {
  return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}

// Sama persis dengan label yang sudah dipakai customer di /order/:order_token
// (lihat pages/public/OrderQr.jsx) supaya istilah status konsisten di seluruh
// aplikasi -- owner tidak bingung kalau bandingkan tampilan admin vs customer.
const STATUS_LABELS = {
  pending: 'Menunggu Pembayaran',
  paid: 'Sudah Dibayar',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
}
const STATUS_BADGE_CLASS = {
  pending: 'badge-status--warn',
  paid: 'badge-status--on',
  completed: 'badge-status--on',
  cancelled: 'badge-status--off',
}

const IconReceipt = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full">
    <path d="M6 2h9l3 3v17H6z" /><path d="M15 2v3h3" /><path d="M9 12h6M9 16h6" />
  </svg>
)
const IconChevron = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 transition-transform">
    <path d="m6 9 6 6 6-6" />
  </svg>
)

function TipeBadge({ tipe }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-600">
      <span className={`w-1.5 h-1.5 rounded-full ${tipe === 'online' ? 'bg-brand-yellow-500' : 'bg-brand-red-500'}`} />
      {tipe === 'online' ? 'Online' : 'Walk-in'}
    </span>
  )
}

// Detail item 1 order -- di-load on-demand begitu barisnya di-expand, supaya
// tab ini tetap ringan walau rentang tanggalnya berisi banyak order
// (reportsApi.js sengaja tidak join order_items ke query utama).
function OrderItemsDetail({ orderId }) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetchOrderItems(orderId)
      .then((data) => {
        if (!cancelled) setItems(data)
      })
      .catch((err) => {
        if (!cancelled) setError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [orderId])

  if (error) return <p className="text-xs text-brand-red-600 px-3 py-2">Gagal memuat item: {error}</p>
  if (items === null) return <p className="text-xs text-ink-600 px-3 py-2">Memuat item...</p>
  if (items.length === 0) return <p className="text-xs text-ink-600 px-3 py-2">Tidak ada item.</p>

  return (
    <div className="px-3 py-2 space-y-1.5">
      {items.map((it) => (
        <div key={it.id} className="flex items-center justify-between text-xs">
          <span className="text-ink-900">
            {it.qty}x {it.nama_produk} <span className="text-ink-600">({it.rasa})</span>
          </span>
          <span className="text-ink-600">{formatRupiah(it.subtotal)}</span>
        </div>
      ))}
    </div>
  )
}

export default function AdminPesanan() {
  const filter = useDateRangeFilter()
  const { range } = filter

  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [expandedId, setExpandedId] = useState(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (!range) {
        setOrders([])
        setLoading(false)
        return
      }
      setLoading(true)
      setErrorMsg('')
      try {
        const data = await fetchOrdersInRange(range)
        if (!cancelled) setOrders(data)
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range?.start?.getTime(), range?.end?.getTime()])

  const summary = summarizeOrders(orders)

  function toggleExpand(id) {
    setExpandedId((cur) => (cur === id ? null : id))
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-5">
        <span className="stat-icon p-2">{IconReceipt}</span>
        <div>
          <h1 className="font-display text-2xl text-ink-900 leading-tight">Riwayat Pesanan</h1>
          <p className="text-ink-600 text-sm">Semua transaksi walk-in & online sesuai rentang tanggal.</p>
        </div>
      </div>

      <DateRangeFilter filter={filter} />

      {!loading && orders.length > 0 && (
        <p className="text-sm text-ink-600 mb-4">
          {orders.length} order ditemukan · Total Penjualan (Sudah Dibayar/Selesai):{' '}
          <span className="font-medium text-ink-900">{formatRupiah(summary.totalPenjualan)}</span>
        </p>
      )}

      {errorMsg && <p className="text-sm text-brand-red-600 mb-4">Gagal memuat data: {errorMsg}</p>}

      {/* Desktop: tabel. Mobile: kartu (pola sama seperti AdminVoucher/AdminProduk). */}
      <div className="surface-card rounded-2xl overflow-hidden hidden md:block">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-ink-900/10">
              <th className="p-3 text-sm text-ink-600">Waktu</th>
              <th className="p-3 text-sm text-ink-600">Customer</th>
              <th className="p-3 text-sm text-ink-600">Tipe</th>
              <th className="p-3 text-sm text-ink-600">Status</th>
              <th className="p-3 text-sm text-ink-600">Total</th>
              <th className="p-3 text-sm text-ink-600"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-ink-600 text-sm">Memuat...</td>
              </tr>
            )}
            {!loading && orders.map((o) => (
              <Fragment key={o.id}>
                <tr
                  onClick={() => toggleExpand(o.id)}
                  className="data-row border-b border-ink-900/5 last:border-0 cursor-pointer"
                >
                  <td className="p-3 text-sm text-ink-900 whitespace-nowrap">{formatWaktu(o.created_at)}</td>
                  <td className="p-3 text-sm text-ink-900">{o.nama_customer || '-'}</td>
                  <td className="p-3"><TipeBadge tipe={o.tipe} /></td>
                  <td className="p-3">
                    <span className={`badge-status ${STATUS_BADGE_CLASS[o.status] || 'badge-status--off'}`}>
                      {STATUS_LABELS[o.status] || o.status}
                    </span>
                  </td>
                  <td className="p-3 text-sm font-medium text-ink-900">{formatRupiah(o.total)}</td>
                  <td className="p-3 w-8">
                    <span className={expandedId === o.id ? 'rotate-180 inline-block' : 'inline-block'}>{IconChevron}</span>
                  </td>
                </tr>
                {expandedId === o.id && (
                  <tr className="bg-ink-900/[0.02]">
                    <td colSpan={6}>
                      <OrderItemsDetail orderId={o.id} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {!loading && orders.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-ink-600 text-sm">
                  Tidak ada order di rentang tanggal ini.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="md:hidden space-y-3">
        {loading && <p className="text-center text-ink-600 text-sm py-4">Memuat...</p>}
        {!loading && orders.map((o) => (
          <div key={o.id} className="surface-card rounded-2xl p-4 animate-fade-up">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium text-ink-900">{o.nama_customer || '-'}</p>
                <p className="text-xs text-ink-600 mt-0.5">{formatWaktu(o.created_at)}</p>
              </div>
              <span className={`badge-status shrink-0 ${STATUS_BADGE_CLASS[o.status] || 'badge-status--off'}`}>
                {STATUS_LABELS[o.status] || o.status}
              </span>
            </div>
            <div className="flex items-center justify-between mt-2">
              <TipeBadge tipe={o.tipe} />
              <p className="text-sm font-medium text-ink-900">{formatRupiah(o.total)}</p>
            </div>
            <button
              onClick={() => toggleExpand(o.id)}
              className="text-xs text-brand-red-600 mt-2 inline-flex items-center gap-1"
            >
              {expandedId === o.id ? 'Sembunyikan item' : 'Lihat item'}
              <span className={expandedId === o.id ? 'rotate-180 inline-block' : 'inline-block'}>{IconChevron}</span>
            </button>
            {expandedId === o.id && (
              <div className="mt-2 border-t border-ink-900/10 pt-2">
                <OrderItemsDetail orderId={o.id} />
              </div>
            )}
          </div>
        ))}
        {!loading && orders.length === 0 && (
          <p className="text-center text-ink-600 text-sm py-4">Tidak ada order di rentang tanggal ini.</p>
        )}
      </div>
    </div>
  )
}
