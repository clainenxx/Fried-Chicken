import { useEffect, useState } from 'react'
import DateRangeFilter from '../../components/admin/DateRangeFilter'
import { useDateRangeFilter } from '../../hooks/useDateRangeFilter'
import { fetchOrdersInRange, summarizeOrders } from '../../features/orders/reportsApi'
import { fetchActiveProducts } from '../../features/products/productsApi'

function formatRupiah(value) {
  return Number(value || 0).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

const IconSales = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full">
    <path d="M3 3v18h18" /><path d="m7 15 4-5 3 3 5-7" />
  </svg>
)
const IconReceipt = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full">
    <path d="M6 2h9l3 3v17H6z" /><path d="M15 2v3h3" /><path d="M9 12h6M9 16h6" />
  </svg>
)
const IconAvg = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full">
    <path d="M12 20V10M18 20V4M6 20v-4" />
  </svg>
)
const IconProduct = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full">
    <path d="M20 7 12 3 4 7v10l8 4 8-4z" /><path d="M4 7l8 4 8-4" /><path d="M12 11v10" />
  </svg>
)

export default function AdminDashboard() {
  const filter = useDateRangeFilter()
  const { range } = filter

  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [produkAktifCount, setProdukAktifCount] = useState(null)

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

  // Jumlah produk aktif -- statistik "sekarang" (bukan per rentang tanggal),
  // jadi cukup di-load sekali saat tab dibuka, terpisah dari filter tanggal.
  useEffect(() => {
    fetchActiveProducts()
      .then((data) => setProdukAktifCount(data.length))
      .catch(() => setProdukAktifCount(null))
  }, [])

  const summary = summarizeOrders(orders)

  const STATS = [
    { label: 'Total Penjualan', value: formatRupiah(summary.totalPenjualan), icon: IconSales },
    { label: 'Jumlah Transaksi', value: String(summary.jumlahTransaksi), icon: IconReceipt },
    { label: 'Rata-rata / Transaksi', value: formatRupiah(summary.rataRataTransaksi), icon: IconAvg },
    { label: 'Produk Aktif', value: produkAktifCount === null ? '—' : String(produkAktifCount), icon: IconProduct },
  ]

  return (
    <div>
      <div className="mb-5">
        <h1 className="font-display text-2xl text-ink-900 leading-tight">Dashboard</h1>
        <p className="text-ink-600 text-sm">Ringkasan penjualan sesuai rentang tanggal yang dipilih.</p>
      </div>

      <DateRangeFilter filter={filter} />

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {STATS.map((s) => (
          <div key={s.label} className="stat-card animate-fade-up">
            <span className="stat-icon p-2 mb-2 inline-flex">{s.icon}</span>
            <p className="text-ink-600 text-xs mb-1">{s.label}</p>
            <p className="font-display text-xl text-ink-900">{loading && s.label !== 'Produk Aktif' ? '…' : s.value}</p>
          </div>
        ))}
      </div>

      {errorMsg && (
        <p className="text-sm text-brand-red-600 mb-4">Gagal memuat data: {errorMsg}</p>
      )}

      <div className="surface-card rounded-2xl p-5 md:p-6 animate-fade-up">
        <h2 className="font-display text-lg text-ink-900 mb-4">Rincian Rentang Ini</h2>
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
          <div className="flex justify-between border-b border-ink-900/5 pb-2">
            <span className="text-ink-600">Transaksi Walk-in (kasir)</span>
            <span className="font-medium text-ink-900">{summary.jumlahWalkin}</span>
          </div>
          <div className="flex justify-between border-b border-ink-900/5 pb-2">
            <span className="text-ink-600">Transaksi Online</span>
            <span className="font-medium text-ink-900">{summary.jumlahOnline}</span>
          </div>
          <div className="flex justify-between border-b border-ink-900/5 pb-2">
            <span className="text-ink-600">Total Diskon Voucher</span>
            <span className="font-medium text-ink-900">{formatRupiah(summary.totalDiskon)}</span>
          </div>
          <div className="flex justify-between border-b border-ink-900/5 pb-2">
            <span className="text-ink-600">Menunggu Pembayaran</span>
            <span className="font-medium text-ink-900">{summary.jumlahPending}</span>
          </div>
          <div className="flex justify-between border-b border-ink-900/5 pb-2 sm:border-0 sm:pb-0">
            <span className="text-ink-600">Dibatalkan / Kadaluarsa</span>
            <span className="font-medium text-ink-900">{summary.jumlahDibatalkan}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-600">Total Order Dibuat (semua status)</span>
            <span className="font-medium text-ink-900">{summary.jumlahOrderDalamRentang}</span>
          </div>
        </div>
        <p className="text-xs text-ink-600 mt-4">
          "Total Penjualan" hanya menghitung order berstatus <span className="font-medium">Sudah Dibayar</span> atau{' '}
          <span className="font-medium">Selesai</span> — order yang masih menunggu pembayaran atau dibatalkan tidak
          ikut dihitung, supaya angkanya cocok dengan uang yang benar-benar diterima.
        </p>
      </div>
    </div>
  )
}
