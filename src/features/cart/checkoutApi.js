import { supabase } from '../../lib/supabaseClient'

// Kirim hanya product_id/rasa/qty — harga TIDAK pernah dikirim dari sini.
// Server (Edge Function kasir-checkout) yang mengambil ulang harga dari DB
// dan menghitung total, sesuai AGENTS.md §4 & ARCHITECTURE.md §5.2-§5.3.
export async function checkout({ items, metode, voucherCode }) {
  const { data, error } = await supabase.functions.invoke('kasir-checkout', {
    body: {
      items: items.map((it) => ({ product_id: it.product_id, rasa: it.rasa, qty: it.qty })),
      metode,
      voucher_code: voucherCode || undefined,
    },
  })

  if (error) throw new Error(error.message)
  if (data?.error) throw new Error(data.error)
  return data
}

// Checkout customer online (Modul 10) — TANPA login, dipanggil dari
// /checkout. Sama seperti checkout() kasir: harga item tidak dikirim,
// server (Edge Function public-checkout) yang ambil ulang dari DB.
// Mengembalikan { success, order, snap_token } — snap_token dipakai
// frontend untuk buka popup Midtrans Snap (window.snap.pay).
export async function publicCheckout({ items, namaCustomer, noTelp, email, voucherCode }) {
  const { data, error } = await supabase.functions.invoke('public-checkout', {
    body: {
      items: items.map((it) => ({ product_id: it.product_id, rasa: it.rasa, qty: it.qty })),
      nama_customer: namaCustomer,
      no_telp: noTelp,
      email,
      voucher_code: voucherCode || undefined,
    },
  })

  if (error) throw new Error(error.message)
  if (data?.error) throw new Error(data.error)
  return data
}

// Cek status TERKINI 1 order lewat id-nya -- dipakai kasir (Dashboard.jsx)
// buat verifikasi ulang ke server begitu popup pembayaran QRIS dipulihkan
// setelah reload/hard reload, supaya tidak mengandalkan data lama di
// localStorage untuk hal yang berhubungan dengan status pembayaran (AGENTS.md
// §4 -- status pembayaran tidak pernah dipercaya dari cache/client).
// Kasir/admin sudah punya akses SELECT langsung ke tabel `orders` lewat RLS
// "orders_select_staff" (0002_schema_and_rls.sql), jadi tidak perlu Edge
// Function baru untuk ini.
export async function fetchOrderStatus(orderId) {
  const { data, error } = await supabase
    .from('orders')
    .select('id, status, total')
    .eq('id', orderId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  return data
}

// Batalkan manual transaksi QRIS yang masih menunggu (tombol "Batalkan
// Pembayaran" di PaymentModal). Modul 18 (security hardening): sebelumnya
// ini UPDATE langsung ke tabel `orders` lewat RLS "orders_update_staff" --
// policy itu SUDAH DICABUT (migration 0006_orders_security_hardening.sql)
// karena mengizinkan UPDATE kolom apapun oleh kasir manapun, bukan cuma
// transisi status ini. Sekarang lewat RPC `cancel_pending_order` (SECURITY
// DEFINER) yang guard atomic-nya PERSIS sama (`status='pending'` sebelum
// diubah), ditambah restore stok yang sempat dipotong saat order ini dibuat
// (Modul 17 -- sebelumnya bug, stok tidak pernah dikembalikan saat batal).
export async function cancelPendingPayment(orderId) {
  const { data, error } = await supabase.rpc('cancel_pending_order', { p_order_id: orderId })

  if (error) {
    if (error.message?.includes('ORDER_TIDAK_BISA_DIBATALKAN')) {
      throw new Error(
        'Transaksi ini sudah berubah status (kemungkinan baru saja dibayar atau sudah kadaluarsa), tidak bisa dibatalkan manual.'
      )
    }
    throw new Error(error.message)
  }
  return data
}

// Ambil detail 1 order lewat order_token-nya (dipakai di halaman
// /order/:orderToken). Lookup lewat Edge Function get-order karena tabel
// orders sengaja tidak punya policy SELECT untuk anon (ARCHITECTURE.md §5.1).
export async function fetchOrderByToken(orderToken) {
  const { data, error } = await supabase.functions.invoke('get-order', {
    body: { order_token: orderToken },
  })

  if (error) throw new Error(error.message)
  if (data?.error) throw new Error(data.error)
  return data
}
