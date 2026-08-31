import { Fragment, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import DateRangeFilter from '../../components/admin/DateRangeFilter'
import { useDateRangeFilter } from '../../hooks/useDateRangeFilter'
import { fetchOnlineOrdersInRange, fetchOnlineOrderById, fetchOrderItems, fetchVoucherInfo } from '../../features/orders/onlineOrdersApi'
import { getStoreChannel, REALTIME_EVENTS } from '../../lib/realtime'

function formatRupiah(value) {
  return Number(value || 0).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

function formatWaktu(iso) {
  return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}

// Label sama persis dengan yang dipakai customer di /order/:order_token
// (pages/public/OrderQr.jsx) & admin (AdminPesanan.jsx) supaya istilah
// status konsisten di seluruh aplikasi.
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

const IconOrders = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full">
    <path d="M6 2h9l3 3v17H6z" /><path d="M15 2v3h3" /><path d="M9 12h6M9 16h6" />
  </svg>
)
const IconChevron = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 transition-transform">
    <path d="m6 9 6 6 6-6" />
  </svg>
)
const IconBack = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
    <path d="m15 18-6-6 6-6" />
  </svg>
)
const IconCheck = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
    <path d="M20 6 9 17l-5-5" />
  </svg>
)
const IconClock = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" />
  </svg>
)

// Badge kecil khusus "sudah diambil / belum" — beda dari status pembayaran
// (satu order bisa status 'paid' tapi belum diambil, atau 'completed' yang
// otomatis berarti sudah diambil).
function DiambilBadge({ order }) {
  const sudahDiambil = order.sudah_diambil || order.status === 'completed'
  if (order.status === 'pending' || order.status === 'cancelled') {
    return <span className="text-xs text-ink-600">-</span>
  }
  return sudahDiambil ? (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
      {IconCheck} Sudah diambil
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600">
      {IconClock} Belum diambil
    </span>
  )
}

// Detail 1 order: item yang dipesan + info voucher (kalau pakai) + rincian
// subtotal/diskon/total. Di-load on-demand begitu baris di-expand, sama
// seperti pola OrderItemsDetail di AdminPesanan.jsx — supaya list tetap
// ringan walau rentang tanggalnya berisi banyak order.
function OrderDetail({ order }) {
  const [items, setItems] = useState(null)
  const [voucher, setVoucher] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const [itemsData, voucherData] = await Promise.all([
          fetchOrderItems(order.id),
          order.voucher_id ? fetchVoucherInfo(order.voucher_id) : Promise.resolve(null),
        ])
        if (!cancelled) {
          setItems(itemsData)
          setVoucher(voucherData)
        }
      } catch (err) {
        if (!cancelled) setError(err.message)
      }
    }

    load()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id, order.voucher_id])

  if (error) return <p className="text-xs text-brand-red-600 px-3 py-2">Gagal memuat detail: {error}</p>
  if (items === null) return <p className="text-xs text-ink-600 px-3 py-2">Memuat detail...</p>

  return (
    <div className="px-3 py-3 space-y-3">
      <div>
        <p className="text-xs font-medium text-ink-900 mb-1.5">Item dipesan</p>
        {items.length === 0 ? (
          <p className="text-xs text-ink-600">Tidak ada item.</p>
        ) : (
          <div className="space-y-1">
            {items.map((it) => (
              <div key={it.id} className="flex items-center justify-between text-xs">
                <span className="text-ink-900">
                  {it.qty}x {it.nama_produk} <span className="text-ink-600">({it.rasa})</span>
                </span>
                <span className="text-ink-600">{formatRupiah(it.subtotal)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <p className="text-xs font-medium text-ink-900 mb-1.5">Kontak customer</p>
        <div className="text-xs text-ink-700 space-y-0.5">
          <p>Nama: <span className="text-ink-900">{order.nama_customer || '-'}</span></p>
          <p>No. Telp: <span className="text-ink-900">{order.no_telp || '-'}</span></p>
          <p>Email: <span className="text-ink-900">{order.email || '-'}</span></p>
        </div>
      </div>

      <div className="border-t border-ink-900/10 pt-2 text-xs space-y-1">
        <div className="flex items-center justify-between text-ink-700">
          <span>Subtotal</span>
          <span>{formatRupiah(order.subtotal)}</span>
        </div>
        <div className="flex items-center justify-between text-ink-700">
          <span>
            Voucher {voucher ? <span className="font-medium text-brand-red-600">({voucher.code} · -{voucher.persenDiskon}%)</span> : <span className="text-ink-600">(tidak pakai)</span>}
          </span>
          <span>{order.diskon > 0 ? `-${formatRupiah(order.diskon)}` : formatRupiah(0)}</span>
        </div>
        <div className="flex items-center justify-between font-medium text-ink-900 text-sm pt-1 border-t border-ink-900/5">
          <span>Total</span>
          <span>{formatRupiah(order.total)}</span>
        </div>
      </div>
    </div>
  )
}

export default function PesananOnline() {
  const navigate = useNavigate()
  const filter = useDateRangeFilter()
  const { range } = filter

  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [expandedId, setExpandedId] = useState(null)

  // Ref supaya handler realtime (effect-nya cuma jalan sekali, lihat di
  // bawah) selalu bisa akses rentang tanggal TERKINI tanpa perlu
  // subscribe/unsubscribe channel ulang tiap owner ganti filter tanggal.
  const rangeRef = useRef(range)
  useEffect(() => {
    rangeRef.current = range
  }, [range])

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
        const data = await fetchOnlineOrdersInRange(range)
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

  // Realtime: begitu kasir scan QR pickup (order_completed) atau webhook
  // Midtrans konfirmasi bayar (payment_success), baris yang cocok di-update
  // langsung di state lokal -- tanpa reload & tanpa fetch ulang seluruh list.
  // Channel yang sama dipakai di seluruh app (store-main-channel, lihat
  // lib/realtime.js) -- kita cuma DENGARKAN di sini, tidak pernah mengirim,
  // jadi aman dipasang di halaman manapun tanpa bentrok dengan channel
  // long-lived milik Dashboard.jsx (/kasir).
  //
  // Order yang BELUM ada di list (baru dibuat & langsung dibayar setelah
  // halaman ini dibuka) di-fetch on-demand lewat `fetchOnlineOrderById` lalu
  // di-prepend ke atas list -- supaya owner tidak perlu reload manual untuk
  // lihat order baru. Order di luar rentang tanggal yang sedang ditampilkan
  // sengaja tidak dimasukkan (lihat komentar di `fetchOnlineOrderById`).
  useEffect(() => {
    async function handleOrderEvent(orderId, patch) {
      if (!orderId) return
      let found = false
      setOrders((cur) => {
        if (!cur.some((o) => o.id === orderId)) return cur
        found = true
        return cur.map((o) => (o.id === orderId ? { ...o, ...patch } : o))
      })
      if (found) return

      // Belum ada di list -- coba fetch, lalu prepend kalau memang masuk
      // rentang tanggal yang sedang ditampilkan & tipenya online.
      try {
        const fresh = await fetchOnlineOrderById(orderId, rangeRef.current)
        if (fresh) {
          setOrders((cur) => (cur.some((o) => o.id === fresh.id) ? cur : [{ ...fresh, ...patch }, ...cur]))
        }
      } catch (err) {
        console.error('Gagal fetch order baru dari event realtime:', err.message)
      }
    }

    const channel = getStoreChannel()
    channel
      .on('broadcast', { event: REALTIME_EVENTS.ORDER_COMPLETED }, ({ payload }) => {
        handleOrderEvent(payload?.order_id, { status: 'completed', sudah_diambil: true })
      })
      .on('broadcast', { event: REALTIME_EVENTS.PAYMENT_SUCCESS }, ({ payload }) => {
        handleOrderEvent(payload?.order_id, { status: 'paid' })
      })
      .subscribe()
    return () => {
      channel.unsubscribe()
    }
  }, [])

  function toggleExpand(id) {
    setExpandedId((cur) => (cur === id ? null : id))
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 glass-nav">
        <div className="flex items-center gap-3 px-4 py-3 md:px-6">
          <button
            onClick={() => navigate('/kasir')}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-white/85 hover:bg-white/10 transition-colors shrink-0"
            aria-label="Kembali ke Kasir"
            title="Kembali ke Kasir"
          >
            {IconBack}
          </button>
          <div className="min-w-0">
            <p className="font-display text-white text-sm leading-tight truncate">Pesanan Online</p>
            <p className="text-xs text-white/65 truncate">Riwayat order dari customer online</p>
          </div>
        </div>
      </header>

      <div className="p-4 md:p-6">
        <div className="admin-panel glass-light rounded-2xl p-4 md:p-7">
        <div className="flex items-center gap-3 mb-5">
          <span className="stat-icon p-2">{IconOrders}</span>
          <div>
            <h1 className="font-display text-2xl text-ink-900 leading-tight">Pesanan Online</h1>
            <p className="text-ink-600 text-sm">Item, voucher, total, kontak, & status pengambilan tiap order online.</p>
          </div>
        </div>

        <DateRangeFilter filter={filter} />

        {!loading && orders.length > 0 && (
          <p className="text-sm text-ink-600 mb-4">{orders.length} order online ditemukan.</p>
        )}

        {errorMsg && <p className="text-sm text-brand-red-600 mb-4">Gagal memuat data: {errorMsg}</p>}

        {/* Desktop: tabel. Mobile: kartu — pola sama persis dengan AdminPesanan.jsx. */}
        <div className="surface-card rounded-2xl overflow-hidden hidden md:block">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-ink-900/10">
                <th className="p-3 text-sm text-ink-600">Waktu</th>
                <th className="p-3 text-sm text-ink-600">Customer</th>
                <th className="p-3 text-sm text-ink-600">Status Bayar</th>
                <th className="p-3 text-sm text-ink-600">Status Ambil</th>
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
                    <td className="p-3 text-sm text-ink-900">
                      {o.nama_customer || '-'}
                      <p className="text-xs text-ink-600">{o.email || '-'}</p>
                    </td>
                    <td className="p-3">
                      <span className={`badge-status ${STATUS_BADGE_CLASS[o.status] || 'badge-status--off'}`}>
                        {STATUS_LABELS[o.status] || o.status}
                      </span>
                    </td>
                    <td className="p-3"><DiambilBadge order={o} /></td>
                    <td className="p-3 text-sm font-medium text-ink-900">{formatRupiah(o.total)}</td>
                    <td className="p-3 w-8">
                      <span className={expandedId === o.id ? 'rotate-180 inline-block' : 'inline-block'}>{IconChevron}</span>
                    </td>
                  </tr>
                  {expandedId === o.id && (
                    <tr className="bg-ink-900/[0.02]">
                      <td colSpan={6}>
                        <OrderDetail order={o} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {!loading && orders.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-ink-600 text-sm">
                    Tidak ada order online di rentang tanggal ini.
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
                <div className="min-w-0">
                  <p className="font-medium text-ink-900 truncate">{o.nama_customer || '-'}</p>
                  <p className="text-xs text-ink-600 truncate">{o.email || '-'}</p>
                  <p className="text-xs text-ink-600 mt-0.5">{formatWaktu(o.created_at)}</p>
                </div>
                <span className={`badge-status shrink-0 ${STATUS_BADGE_CLASS[o.status] || 'badge-status--off'}`}>
                  {STATUS_LABELS[o.status] || o.status}
                </span>
              </div>
              <div className="flex items-center justify-between mt-2">
                <DiambilBadge order={o} />
                <p className="text-sm font-medium text-ink-900">{formatRupiah(o.total)}</p>
              </div>
              <button
                onClick={() => toggleExpand(o.id)}
                className="text-xs text-brand-red-600 mt-2 inline-flex items-center gap-1"
              >
                {expandedId === o.id ? 'Sembunyikan detail' : 'Lihat detail'}
                <span className={expandedId === o.id ? 'rotate-180 inline-block' : 'inline-block'}>{IconChevron}</span>
              </button>
              {expandedId === o.id && (
                <div className="mt-2 border-t border-ink-900/10 pt-2">
                  <OrderDetail order={o} />
                </div>
              )}
            </div>
          ))}
          {!loading && orders.length === 0 && (
            <p className="text-center text-ink-600 text-sm py-4">Tidak ada order online di rentang tanggal ini.</p>
          )}
        </div>
        </div>
      </div>
    </div>
  )
}
