import { supabase } from '../../lib/supabaseClient'
import { fetchOrderItems } from './reportsApi'

// Re-export supaya PesananOnline.jsx cukup import 1 file (pola sama seperti
// AdminPesanan.jsx yang import langsung dari reportsApi).
export { fetchOrderItems }

// Kolom yang dibutuhkan page ini — beda dari ORDER_COLUMNS di reportsApi.js
// karena butuh voucher_id (untuk lookup kode voucher via RPC di bawah) dan
// TIDAK butuh kolom tipe (halaman ini memang cuma untuk order online, sudah
// difilter di query .eq('tipe', 'online')).
const ONLINE_ORDER_COLUMNS =
  'id, order_token, status, nama_customer, no_telp, email, subtotal, diskon, total, voucher_id, sudah_diambil, created_at'

// Ambil semua order ONLINE (bukan walk-in) dalam rentang tanggal, dipakai
// khusus untuk page /kasir/pesanan-online. Pola query sama dengan
// `fetchOrdersInRange` di reportsApi.js, hanya ditambah filter tipe.
export async function fetchOnlineOrdersInRange(range) {
  if (!range) return []
  const { data, error } = await supabase
    .from('orders')
    .select(ONLINE_ORDER_COLUMNS)
    .eq('tipe', 'online')
    .gte('created_at', range.start.toISOString())
    .lt('created_at', range.end.toISOString())
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message)
  return data || []
}

// Ambil 1 order online by id — dipakai saat event realtime (`payment_success`
// atau `order_completed`) datang untuk order yang belum ada di list yang
// sedang ditampilkan (order baru dibuat & langsung dibayar setelah halaman
// dibuka). `p_range_start`/`p_range_end` opsional -- kalau diisi, hasil
// difilter supaya cuma order yang jatuh di rentang tanggal yang SEDANG
// ditampilkan yang di-return (order di luar rentang aktif sengaja tidak
// dimasukkan ke list, biar tidak membingungkan owner yang sedang lihat
// rentang tanggal tertentu).
export async function fetchOnlineOrderById(orderId, range) {
  if (!orderId) return null
  let query = supabase.from('orders').select(ONLINE_ORDER_COLUMNS).eq('id', orderId).eq('tipe', 'online')
  if (range?.start) query = query.gte('created_at', range.start.toISOString())
  if (range?.end) query = query.lt('created_at', range.end.toISOString())

  const { data, error } = await query.maybeSingle()
  if (error) throw new Error(error.message)
  return data || null
}

// Ambil kode voucher (kalau ada) lewat RPC `get_voucher_code` (Modul 14,
// 0004_voucher_code_lookup_rpc.sql) — sengaja TIDAK query langsung ke tabel
// `vouchers` karena kasir tidak (dan sebaiknya tidak) punya SELECT langsung
// ke tabel itu (lihat komentar di migration-nya). Di-load on-demand saat
// baris di-expand, sama seperti fetchOrderItems, supaya tidak nembak banyak
// request sekaligus saat list order pertama kali dimuat.
export async function fetchVoucherInfo(voucherId) {
  if (!voucherId) return null
  const { data, error } = await supabase.rpc('get_voucher_code', { p_voucher_id: voucherId })
  if (error) throw new Error(error.message)
  if (!data?.found) return null
  return { code: data.code, persenDiskon: data.persen_diskon }
}
