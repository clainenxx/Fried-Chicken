// /display TIDAK PERNAH menyimpan apapun ke database -- ia murni cermin dari
// broadcast realtime kasir (lihat useRealtimeCart.js). Konsekuensinya: kalau
// halaman ini di-reload/hard reload, seluruh state React (snapshot cart & QR
// yang sedang tampil) hilang total dan /display balik ke layar kosong sampai
// ada broadcast BERIKUTNYA dari kasir -- padahal transaksi yang sedang
// berjalan belum tentu berubah (mis. customer masih berdiri di depan kasir,
// belum sempat scan QR-nya). Device /display juga sering di-reload manual
// (freeze, ganti device, dll.) padahal transaksinya masih sama persis.
//
// Fix: simpan snapshot cart & QR terakhir yang diterima ke localStorage
// setiap kali berubah, lalu pulihkan sebagai tampilan AWAL saat /display
// dibuka lagi -- sebelum broadcast baru sempat masuk.
//
// Beda dengan pendingPaymentStorage.js: di sana status pembayaran WAJIB
// diverifikasi ulang ke server sebelum dipercaya (AGENTS.md §4, karena itu
// keputusan soal uang). Di sini /display cuma menampilkan ulang apa yang
// TERAKHIR KALI dikirim kasir -- tidak pernah dipakai untuk memutuskan
// apapun soal uang, jadi aman dipulihkan langsung dari cache tanpa
// verifikasi server. Satu-satunya validasi yang tetap dilakukan: QR yang
// expires_at-nya sudah lewat TIDAK dipulihkan (disamakan dengan perilaku
// countdown normal yang otomatis menghapus QR begitu waktunya habis).
//
// Catatan: kalau kasir sempat mengubah cart ATAU QR (checkout/expired/
// dibatalkan) PERSIS selagi /display mati koneksi (reload lama/wifi
// putus), cache ini bisa sesaat menampilkan data yang sudah basi sampai
// ada broadcast berikutnya dari kasir. Untuk MVP ini dianggap cukup --
// kalau nanti mau lebih presisi, bisa ditambah event "request_sync" yang
// kasir jawab begitu /display baru konek (future work).
const SNAPSHOT_KEY = 'ayamku_display_cart_snapshot_v1'
const QR_KEY = 'ayamku_display_qr_v1'

// { items, voucher, subtotal, diskon, total } | null
export function saveDisplaySnapshot(snapshot) {
  try {
    if (snapshot) {
      localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot))
    } else {
      localStorage.removeItem(SNAPSHOT_KEY)
    }
  } catch {
    // localStorage bisa gagal (mode privat/penuh) -- /display tetap jalan
    // normal di tab ini, cuma tidak akan otomatis pulih kalau di-reload.
  }
}

export function loadDisplaySnapshot() {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

// { qr_url, total, order_id, expires_at } | null
export function saveDisplayQr(qr) {
  try {
    if (qr) {
      localStorage.setItem(QR_KEY, JSON.stringify(qr))
    } else {
      localStorage.removeItem(QR_KEY)
    }
  } catch {
    // no-op -- lihat catatan di saveDisplaySnapshot
  }
}

export function loadDisplayQr() {
  try {
    const raw = localStorage.getItem(QR_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    // QR yang sudah kadaluarsa jangan dipulihkan -- samakan dengan
    // perilaku countdown normal di Display.jsx yang otomatis
    // menyembunyikan QR begitu waktunya habis.
    if (!parsed?.expires_at || parsed.expires_at <= Date.now()) {
      localStorage.removeItem(QR_KEY)
      return null
    }
    return parsed
  } catch {
    return null
  }
}
