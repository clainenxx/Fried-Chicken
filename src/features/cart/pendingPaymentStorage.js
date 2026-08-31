// Popup pembayaran QRIS di /kasir SENGAJA tidak boleh hilang begitu saja
// kalau kasir reload/hard reload halaman -- harus tetap menunggu sampai
// pembayaran sukses/kadaluarsa, atau dibatalkan manual (permintaan owner).
// Karena state React hilang total saat reload, satu-satunya cara "mengingat"
// ada transaksi QRIS yang masih berjalan adalah menyimpan info minimal-nya
// di localStorage, lalu memverifikasi ulang status SEBENARNYA ke server
// begitu halaman dibuka lagi (status pembayaran tidak pernah dipercaya dari
// cache lokal -- AGENTS.md §4).
const STORAGE_KEY = 'ayamku_kasir_pending_qris_v1'

// { orderId, total, expiresAt } | null
export function savePendingPayment(pending) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pending))
  } catch {
    // localStorage bisa gagal (mode privat/penuh) -- popup tetap jalan
    // normal di tab ini, cuma tidak akan otomatis pulih kalau di-reload.
  }
}

export function loadPendingPayment() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.orderId || !parsed?.expiresAt) return null
    return parsed
  } catch {
    return null
  }
}

export function clearPendingPayment() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // no-op
  }
}
