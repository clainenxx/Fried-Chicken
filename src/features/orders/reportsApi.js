import { supabase } from '../../lib/supabaseClient'

// Status yang dihitung sebagai "penjualan" beneran untuk Dashboard —
// 'paid' & 'completed' sama-sama berarti uang sudah masuk (dikonfirmasi
// server-side lewat webhook Midtrans / cash kasir), bedanya cuma status
// fulfillment (completed = sudah diambil customer). 'pending' (belum
// dibayar) & 'cancelled' (batal/QR QRIS expired) sengaja TIDAK dihitung,
// supaya "Total Penjualan" cocok dengan uang yang benar-benar diterima
// (DoD ARCHITECTURE.md §6 Modul 13: harus cocok dengan hitung manual).
export const SALES_STATUSES = ['paid', 'completed']

const ORDER_COLUMNS =
  'id, order_token, tipe, status, nama_customer, no_telp, email, subtotal, diskon, total, sudah_diambil, created_at'

// Ambil semua order (walk-in + online, semua status) dalam rentang tanggal.
// Difilter berdasarkan `created_at` (bukan kolom "tanggal bayar" — tidak ada
// kolom itu di skema, lihat ARCHITECTURE.md §3), sesuai pola yang sudah
// dipakai di Modul 12 (`ordersApi.js` -> QR_VALID_MS juga pakai `created_at`).
// `end` bersifat EXCLUSIVE (lihat lib/dateRange.js).
export async function fetchOrdersInRange(range) {
  if (!range) return []
  const { data, error } = await supabase
    .from('orders')
    .select(ORDER_COLUMNS)
    .gte('created_at', range.start.toISOString())
    .lt('created_at', range.end.toISOString())
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message)
  return data || []
}

// Detail item per order — di-load on-demand (bukan di-join sekaligus ke
// query utama) supaya tab "Pesanan" tetap ringan kalau rentang tanggalnya
// berisi banyak order; item baru diambil begitu owner klik expand 1 baris.
export async function fetchOrderItems(orderId) {
  const { data, error } = await supabase
    .from('order_items')
    .select('id, nama_produk, rasa, qty, harga_satuan, subtotal')
    .eq('order_id', orderId)
    .order('id', { ascending: true })

  if (error) throw new Error(error.message)
  return data || []
}

// Ringkasan agregat dari daftar order yang sudah di-fetch — dihitung di
// client dari data yang sama persis dengan yang tampil di tab "Pesanan",
// supaya angka "Total Penjualan" di Dashboard selalu bisa dicocokkan manual
// terhadap baris-baris di tab Pesanan (DoD Modul 13).
export function summarizeOrders(orders) {
  const sales = orders.filter((o) => SALES_STATUSES.includes(o.status))
  const totalPenjualan = sales.reduce((sum, o) => sum + Number(o.total || 0), 0)
  const totalDiskon = sales.reduce((sum, o) => sum + Number(o.diskon || 0), 0)
  const jumlahWalkin = sales.filter((o) => o.tipe === 'walkin').length
  const jumlahOnline = sales.filter((o) => o.tipe === 'online').length
  const jumlahTransaksi = sales.length
  const rataRataTransaksi = jumlahTransaksi > 0 ? totalPenjualan / jumlahTransaksi : 0
  const jumlahPending = orders.filter((o) => o.status === 'pending').length
  const jumlahDibatalkan = orders.filter((o) => o.status === 'cancelled').length

  return {
    totalPenjualan,
    totalDiskon,
    jumlahTransaksi,
    jumlahWalkin,
    jumlahOnline,
    rataRataTransaksi,
    jumlahPending,
    jumlahDibatalkan,
    jumlahOrderDalamRentang: orders.length,
  }
}
