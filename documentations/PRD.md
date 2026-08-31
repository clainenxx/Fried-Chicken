# PRD.md — Product Requirements Document

> Dokumen ini adalah **North Star** proyek. Semua keputusan teknis di `ARCHITECTURE.md`, `TODO.md`, dan `WORKFLOW.md` harus selaras dengan dokumen ini. Kalau ada konflik, PRD yang menang.

## 1. Nama Proyek (sementara)
**AyamKu** — Website Fried Chicken (Kasir Dual-Screen + Online Pre-Order & Pickup)
> Ganti nama ini kalau brand sudah fix, lalu update di semua file `.md`.

## 2. Masalah yang Diselesaikan
1. Kasir toko fried chicken saat ini tidak punya sistem digital: pencatatan pesanan manual, customer tidak bisa lihat rincian pesanan & total sebelum bayar, dan pembayaran QRIS tidak terintegrasi (harus tempel QRIS statis di meja).
2. Customer yang mau makan tapi masih di rumah/di jalan harus antre dari nol saat sampai toko — tidak ada cara pre-order & pickup langsung ambil.
3. Tidak ada sistem terpusat untuk kelola produk, laporan penjualan, banner promosi, dan voucher diskon — semua manual.
4. Owner butuh visibilitas: siapa pegawai kasir yang aktif, berapa transaksi hari ini/minggu ini, produk apa yang perlu diupdate.

## 3. Target Pengguna
| Persona | Deskripsi | Kebutuhan Utama |
|---|---|---|
| **Kasir (Cashier)** | Pegawai toko yang input pesanan di depan customer | Input cepat, keranjang jelas, terima QRIS, scan QR pickup |
| **Customer Walk-in** | Datang langsung ke toko, pesan di kasir | Lihat rincian pesanan real-time di layar kedua, bayar QRIS |
| **Customer Online** | Pesan dari rumah/jalan sebelum ke toko | Pilih menu, checkout, dapat QR untuk pickup, terima email konfirmasi |
| **Owner/Admin** | Pemilik bisnis | Kelola produk, banner, voucher, kasir, lihat laporan penjualan |

## 4. Fitur Inti (MVP — In Scope)

### 4.1 Sistem Kasir Dual-Screen (Point of Sale)
- Halaman **Kasir** (butuh login): daftar produk ayam (paha atas, paha bawah, dada, sayap dst.), pilihan rasa (Pedas / Original), input quantity per item, sistem keranjang (tambah/kurang/hapus item).
- **Stok produk (Modul 17, permintaan owner 2026-08-30)**: tiap kartu produk di `/kasir` punya angka stok yang bisa diedit langsung oleh kasir. Stok otomatis berkurang saat checkout (kasir maupun online) — kalau qty pesanan melebihi stok tersisa, transaksi ditolak. Perubahan stok (manual atau otomatis) langsung terlihat di homepage publik (`/`) secara real-time tanpa reload, lewat Supabase Realtime Postgres Changes. Kalau stok produk 0, produk tetap tampil di homepage dengan label "Stok Habis" dan tidak bisa ditambah ke keranjang customer.
- Halaman **Customer Display**: mirror real-time dari keranjang kasir (nama item, rasa, qty, subtotal, total). **Butuh login kasir/admin** (diubah dari desain awal supaya orang luar tidak bisa akses langsung lewat URL) — dibuka lewat tombol "Buka Customer Display" di halaman kasir, biasanya ditampilkan di device kedua.
- Voucher: kasir bisa input kode voucher untuk terapkan diskon ke transaksi berjalan.
- Saat kasir klik **Bayar → QRIS**, kode QR Midtrans muncul otomatis di Customer Display (bukan di layar kasir) agar customer tinggal scan dari HP-nya. Kode QR ini hanya berlaku **15 menit** — kalau belum dibayar dalam waktu itu, otomatis kadaluarsa dan kasir harus mengulang transaksi pembayaran dari awal.
- Setelah pembayaran terkonfirmasi (via webhook Midtrans), transaksi tersimpan sebagai riwayat, dan **kedua layar otomatis reset ke kosong** untuk transaksi berikutnya.
- Semua device (kasir & display) berjalan di browser biasa — tidak butuh hardware monitor khusus, cukup HP/tablet/laptop yang buka website.

### 4.2 Sistem Online Pre-Order & Self Pickup
- Customer buka website publik → pilih produk & rasa → masuk keranjang → checkout.
- Sebelum bayar, isi form: **nama, no. telepon, email**.
- Bayar via Midtrans (QRIS/metode lain yang didukung Midtrans).
- Setelah bayar sukses → redirect ke **halaman QR Code unik** milik order tsb (ini yang discan kasir saat customer sampai toko).
- Email otomatis dikirim ke customer berisi **link permanen** ke halaman QR tsb (jaga-jaga tab browser ke-close).
- Setiap ada order online baru & pembayaran sukses → **email notifikasi** otomatis ke alamat email kasir/toko (alamat ini diatur admin, bukan hardcode).
- Kasir (di halaman kasir) bisa **scan QR** customer saat tiba di toko → sistem verifikasi order valid, sudah dibayar, tandai **"sudah diambil / completed"**. QR pickup ini hanya berlaku **1x24 jam sejak order dibuat** — lewat dari itu, scan akan ditolak walau order belum pernah diambil. Begitu berhasil di-scan, halaman QR milik customer (kalau tabnya masih terbuka) **otomatis menghapus QR & menampilkan notifikasi "sudah diambil"**, tanpa customer perlu me-reload halaman.

### 4.3 Panel Admin/Kasir (Protected — login wajib)
- **Auth**: login nama + password (role: admin & kasir, admin bisa lebih dari kasir dalam hal manajemen).
- **Manajemen Kasir**: tambah/hapus akun kasir.
- **Setting Notifikasi**: form input alamat email tujuan notifikasi order baru.
- **Laporan Penjualan & Riwayat Transaksi**:
  - Filter: Hari ini / Kemarin / Custom range (dari tanggal – sampai tanggal).
  - Total penjualan mengikuti filter yang sama (Semua / Hari ini / Kemarin / Custom range).
- **Manajemen Produk**: tambah, edit, hapus produk; nama, harga, deskripsi (opsional), upload gambar, kategori bagian ayam, opsi rasa.
- **Manajemen Banner Header**: tambah/hapus banner promosi yang tampil di halaman utama website publik.
- **Manajemen Voucher**: buat kode voucher + persentase diskon, aktif/nonaktif kode.
- **Scan QR Pickup**: khusus untuk verifikasi order online yang datang ambil ke toko.

### 4.4 Desain / UI
- Gaya: **clean, rapi, ringan** (tidak berat/lag), **glassmorphism**.
- Palet warna: 60% merah, 30% putih, 10% kuning.
- Responsive — bisa dibuka dari device apapun (HP, tablet, laptop) karena berbasis web.

## 5. Di Luar Scope (Out of Scope) untuk MVP
- Multi-cabang / multi-counter kasir dalam satu toko (MVP asumsi **1 toko, 1 counter kasir aktif** — lihat catatan asumsi di `ARCHITECTURE.md`).
- Aplikasi mobile native (Android/iOS) — semua berbasis web responsif.
- Sistem loyalty/poin member.
- ~~Manajemen stok/inventori bahan baku~~ **Update 2026-08-30 (permintaan owner)**: stok per PRODUK (bukan per bahan baku) sekarang masuk scope MVP — lihat `ARCHITECTURE.md` §6 Modul 17. Ini bukan inventori bahan mentah (ayam/tepung/dst), hanya angka stok per item produk jadi yang bisa diedit kasir & otomatis berkurang saat checkout.
- Integrasi dengan aplikasi ojek online (GoFood/GrabFood).
- Multi-bahasa (default Bahasa Indonesia saja untuk MVP).
- Cetak struk fisik (printer thermal) — MVP hanya digital.
- Refund/pembatalan otomatis via sistem (kalau perlu, dilakukan manual dulu oleh admin).

## 6. Metrik Sukses (indikatif, bisa disesuaikan)
- Waktu transaksi kasir per customer lebih cepat dibanding pencatatan manual.
- Tidak ada downtime saat proses pembayaran QRIS (webhook reliability).
- 0 insiden order online yang "double redeem" QR pickup.
- Laporan penjualan bisa diakses admin tanpa perlu export manual.

## 7. Constraint Teknis (dari pemilik project)
- Frontend: React + Vite → deploy Netlify.
- Backend/DB: Supabase (hanya data teks di tabel, tidak untuk file gambar).
- Storage gambar: Cloudflare R2.
- Payment Gateway: Midtrans.
- Keamanan harus jadi perhatian utama di setiap tahap (lihat `ARCHITECTURE.md` §Security).
