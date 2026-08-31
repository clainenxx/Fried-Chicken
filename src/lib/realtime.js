import { supabase } from './supabaseClient'

// Single-counter assumption (ARCHITECTURE.md §0.1): MVP asumsi 1 toko dengan
// 1 pasang device kasir-display aktif, jadi cukup 1 channel tetap untuk
// semua sinkronisasi. Kalau nanti butuh 2+ counter berjalan bersamaan, ini
// perlu diganti jadi channel per counter_id (future work, catat di TODO.md
// sebelum dikerjakan — lihat WORKFLOW.md §2 soal asumsi arsitektur yang berubah).
export const STORE_CHANNEL_NAME = 'store-main-channel'

// Nama event broadcast dipisah di sini supaya kasir & display selalu pakai
// string yang sama persis (typo di salah satu sisi bikin sync diam-diam gagal).
export const REALTIME_EVENTS = {
  CART_UPDATE: 'cart_update',
  QR_READY: 'qr_ready', // Modul 7: kasir broadcast QR setelah checkout QRIS sukses
  PAYMENT_SUCCESS: 'payment_success', // Modul 7: dibroadcast oleh Edge Function midtrans-webhook
  // QRIS di /display cuma berlaku 15 menit (dihitung dari QR_READY) -- kalau
  // belum dibayar sampai waktu itu, kasir (pemilik timer) broadcast event ini
  // supaya /display otomatis bersihkan QR & kasir wajib ulang transaksi dari
  // awal (permintaan owner, dicatat di ARCHITECTURE.md §4.1 & TODO.md).
  QR_EXPIRED: 'qr_expired',
  // Dibroadcast kasir (Dashboard.jsx) begitu transaksi QRIS yang masih
  // menunggu dibatalkan manual (tombol "Batalkan Pembayaran" di popup
  // pembayaran) -- BEDA dari qr_expired (otomatis 15 menit): ini aksi
  // sengaja oleh kasir. /display mendengarkan supaya QR langsung hilang +
  // tampil pesan "Pembayaran Dibatalkan" sebentar (permintaan owner).
  PAYMENT_CANCELLED: 'payment_cancelled',
  // Dibroadcast oleh ordersApi.verifyPickup begitu QR pickup online berhasil
  // di-scan kasir & order ditandai 'completed' -- supaya halaman /order/:token
  // milik customer bisa auto-update (hapus QR + tampilkan notifikasi) tanpa
  // customer perlu reload (permintaan owner, lihat ordersApi.js).
  ORDER_COMPLETED: 'order_completed',
}

export function getStoreChannel(options) {
  return supabase.channel(STORE_CHANNEL_NAME, options)
}
