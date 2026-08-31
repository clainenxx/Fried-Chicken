# ARCHITECTURE.md — Rencana Implementasi Teknis

> Rujukan wajib sebelum menulis kode. Dipecah jadi modul-modul kecil yang bisa dikerjakan satu-satu, masing-masing punya *Definition of Done* (kriteria selesai) yang jelas. Update `TODO.md` setiap modul berubah status.

## 0. Asumsi Arsitektur Penting (WAJIB dikonfirmasi owner sebelum mulai coding)

Karena beberapa hal diserahkan ke kreativitas AI, berikut asumsi yang diambil — **koreksi di sini kalau salah**:

1. **Single-counter assumption**: MVP mengasumsikan **1 toko dengan 1 pasang device kasir–display aktif** dalam satu waktu. Maka sinkronisasi real-time kasir↔display memakai **1 channel tetap** (`store-main-channel`), bukan sistem pairing dinamis multi-counter. Kalau nanti butuh 2+ counter berjalan bersamaan, perlu fitur tambahan "Counter ID" (masuk ke Phase berikutnya, dicatat di TODO sebagai future work).
2. **Email service**: Supabase tidak mengirim email custom (order notif, link QR) secara native. **Diputuskan pakai Gmail SMTP + App Password** (bukan Resend seperti asumsi awal) karena owner belum punya domain sendiri — Resend tanpa domain terverifikasi cuma bisa kirim ke alamat email akun Resend-nya sendiri, tidak bisa ke customer sembarang. Gmail SMTP gratis, tidak butuh domain, dan port 465/TLS terkonfirmasi didukung Supabase Edge Function (lihat komentar di `supabase/functions/_shared/email.ts`). Limit \~500 email/hari (akun Gmail biasa) — cukup untuk skala 1 toko. Kalau nanti sudah punya domain sendiri, tinggal ganti isi `_shared/email.ts` ke provider lain tanpa ubah kode pemanggil.
3. **QR Code isi**: QR code pickup berisi **URL unik** (`https://domain.com/order/{order_token}`), bukan data mentah. `order_token` adalah UUID v4 random, bukan ID sekuensial — supaya tidak bisa ditebak orang lain.
4. **Realtime sync**: pakai **Supabase Realtime Broadcast** (bukan Postgres Changes) untuk update keranjang kasir→display, karena lebih ringan dan latensi lebih rendah untuk data yang sifatnya sementara (cart belum tentu perlu disimpan tiap keystroke ke DB).
5. **Midtrans integration**: pakai **Midtrans Snap / Core API - QRIS**, dengan **webhook (notification handler)** di Supabase Edge Function untuk konfirmasi pembayaran — status pembayaran **tidak pernah dipercaya dari client**, selalu diverifikasi server-side via signature key Midtrans.
6. Warna & style: 60% merah / 30% putih / 10% kuning, glassmorphism — token desain akan didefinisikan di `frontend-design` tokens saat mulai coding UI.
7. **Batas waktu QR & QRIS (permintaan owner, 2026-08-30)**: QR pickup customer online (`/order/:order_token`) hanya berlaku **1x24 jam sejak order dibuat** (dihitung dari `created_at`, bukan kolom baru — lihat §6 Modul 12). QRIS di `/display` hanya berlaku **15 menit sejak QR ditampilkan** (`custom_expiry` Midtrans, lihat §6 Modul 7). Keduanya memakai 2 event realtime baru di `lib/realtime.js`: `order_completed` (QR pickup baru saja di-scan kasir) dan `qr_expired` (QRIS 15 menit habis) — ditambahkan di channel `store-main-channel` yang sama (§0.1), tidak ada channel baru.

---

## 1. Tech Stack

| Layer | Teknologi | Catatan |
|---|---|---|
| Frontend | React + Vite | Deploy ke Netlify |
| Styling | Tailwind CSS + custom glassmorphism utility | Ringan, tidak berat |
| Backend/DB | Supabase (Postgres) | Hanya data teks/relasional |
| Auth | Supabase Auth (email/password) | Untuk kasir & admin |
| Realtime sync | Supabase Realtime (Broadcast channel) | Kasir ↔ Customer Display |
| Serverless functions | Supabase Edge Functions (Deno) | Midtrans webhook, kirim email, validasi voucher server-side |
| File/Image storage | Cloudflare R2 (S3-compatible API) | Upload via presigned URL, generate dari Edge Function |
| Payment Gateway | Midtrans (Snap + Core API QRIS) | Webhook notification handler |
| Email transaksional | Gmail SMTP + App Password (via `denomailer`) | Kirim link QR ke customer & notifikasi order baru ke toko, dipicu dari `midtrans-webhook` saat order online `paid` |
| QR Code generation | Library `qrcode` (client-side) atau Edge Function | Generate dari `order_token` |
| Hosting | Netlify (frontend) + Supabase Cloud (backend) | Cloudflare R2 untuk asset |

---

## 2. Struktur Halaman (Routes)

### Public (tidak butuh login)
- `/` — Landing page publik: banner header (promo), daftar produk, tombol "Order Sekarang". **Update**: atas permintaan owner, section "menu" (daftar produk + filter kategori) & keranjang (drawer) sudah digabung langsung ke `/` (bukan halaman terpisah) — lihat catatan implementasi di §6 Modul 9.
- `/menu` — (bisa digabung ke `/`) daftar produk lengkap + filter kategori. **Sudah digabung ke `/`** (lihat baris di atas), route `/menu` terpisah tidak dibuat.
- `/cart` — Keranjang customer online + input voucher. Saat ini keranjang tampil sebagai drawer di `/` (state `usePublicCart`); route `/cart` sendiri belum dibuat sebagai halaman penuh, menyusul kalau owner minta halaman terpisah.
- `/checkout` — Form nama, no. telp, email + tombol bayar (redirect ke Midtrans Snap).
- `/order/:order_token` — Halaman QR code pickup unik per order (yang dikirim ke email & jadi redirect setelah bayar).

### Kasir (device layar kasir, butuh login kasir/admin)
- `/kasir/login` — Login kasir. Belum login & coba akses `/kasir` → otomatis redirect ke sini (`RequireRole`).
- `/kasir` — Satu halaman: daftar produk, pilih rasa, qty, keranjang, checkout, bayar (cash/QRIS), **dan tombol "Scan QR Pickup"** yang membuka modal scan (bukan halaman terpisah lagi — diubah dari `/kasir/scan` atas permintaan owner supaya kasir tidak perlu pindah halaman).
- `/kasir/pesanan-online` — **(Baru, Modul 16)** Riwayat order online untuk kasir: item dipesan, info voucher (kalau pakai — kode & persen diskon lewat RPC `get_voucher_code`, bukan SELECT langsung ke tabel `vouchers`), rincian subtotal/diskon/total, kontak customer (nama/no telp/email), dan status sudah diambil/belum. Realtime — baris auto-update begitu order di-scan/dibayar, tanpa reload. Dibuka lewat tombol "Pesanan Online" di topbar `/kasir`.

### Customer Display (device layar kedua, WAJIB login kasir/admin)
- `/display` — Mirror real-time dari `/kasir`, menampilkan item, total, dan QR pembayaran saat checkout. **Diubah dari desain awal** (sebelumnya tanpa login) atas permintaan owner, supaya orang luar tidak bisa akses langsung lewat URL. Dibuka lewat tombol **"Buka Customer Display"** di `/kasir` (biasanya di tab/device kedua — kalau device berbeda, perlu login kasir sekali di device itu juga).

### Admin Panel (butuh login role admin, kasir biasa tidak bisa akses)
- `/admin/login` — Login admin. Belum login & coba akses `/admin` → otomatis redirect ke sini (`RequireRole`).
- `/admin` — **Satu halaman** dengan sidebar tab (diubah dari 7 route terpisah atas permintaan owner, supaya semua menu ada di 1 URL). Tab yang tersedia:
  - Dashboard — ringkasan laporan penjualan (filter tanggal).
  - Produk — CRUD produk.
  - Banner — CRUD banner header.
  - Voucher — CRUD voucher.
  - Pesanan — riwayat semua transaksi (online + walk-in), filter tanggal.
  - Akun Kasir — kelola akun kasir & admin (tambah/hapus).
  - Pengaturan — atur email tujuan notifikasi order baru.

> Catatan role: **admin** = akses `/admin` (semua tab) dan bisa juga buka `/display`. **kasir** = akses `/kasir` (termasuk modal Scan QR & tombol buka `/display`) dan `/display`. Role disimpan di tabel `profiles`, dicek via RLS + route guard `RequireRole` di frontend.
> Catatan implementasi: komponen panel tiap tab admin (`AdminProduk.jsx`, `AdminBanner.jsx`, dkk.) tetap 1 file per fitur di `pages/admin/`, hanya dirender di dalam `AdminPage.jsx` (bukan lagi lewat `<Route>` terpisah) — jadi kalau nambah fitur admin baru, tambahkan komponennya seperti biasa lalu daftarkan di array `TABS` pada `AdminPage.jsx`.

---

## 3. Skema Database (Supabase Postgres) — ringkasan tabel

> Sudah diimplementasi di `supabase/migrations/0002_schema_and_rls.sql` (Modul 2). Ringkasan di bawah ini dijaga tetap sinkron dengan migration tsb — kalau ada perubahan skema, update dua-duanya sekaligus.

- `profiles` — user kasir/admin (id, full_name, email, role, created_at) — terhubung ke `auth.users`. (Modul 1)
- `products` — id, nama, deskripsi (nullable), harga, kategori (bagian ayam), `flavors` jsonb (default `["Original","Pedas"]`, bukan tabel terpisah — cukup array per produk), gambar_url (link ke R2), aktif (bool), `stock` int (default 0, cek `>= 0` — **Modul 17**, permintaan owner 2026-08-30: stok per produk jadi, bukan inventori bahan baku), created_at, updated_at.
- `orders` — id, order_token (UUID unik, dipakai di URL `/order/:order_token`), tipe (`walkin`/`online`), status (`pending`,`paid`,`completed`,`cancelled`), nama_customer, no_telp, email, subtotal, diskon, total, voucher_id (nullable), `sudah_diambil` (bool, anti double-redeem QR), kasir_id (nullable, siapa yang proses walk-in), created_at, updated_at.
- `order_items` — id, order_id, product_id (nullable, on delete set null), nama_produk (snapshot), rasa, qty, harga_satuan, subtotal.
- `vouchers` — id, code (unique), persen_diskon, aktif (bool), tanggal_expired (nullable), min_belanja, created_at. **Tidak ada SELECT untuk publik/kasir** — validasi lewat RPC di Modul 8.
- `banners` — id, gambar_url, judul (opsional), link (opsional), urutan, aktif (bool), created_at.
- `payment_transactions` — id, order_id, midtrans_transaction_id, status Midtrans mentah, raw_payload (jsonb, untuk audit), created_at, updated_at. Hanya ditulis oleh webhook Edge Function (service role); staff hanya bisa SELECT.
- `settings` — key (text, PK), value, updated_at — key-value sederhana, misal `notification_email`. Admin only dari client; Edge Function baca via service role.

Semua tabel RLS enabled, default-deny lalu whitelist per role sesuai §5. Detail lengkap policy ada di komentar `0002_schema_and_rls.sql`.

---


## 4. Alur Sistem (Flow)

### 4.1 Flow Kasir Walk-in
1. Kasir login di `/kasir`.
2. Customer Display dibuka di device kedua di `/display` (kasir login dulu di device itu, atau device sama dengan tab baru yang otomatis terhubung ke session login yang sama — lihat perubahan desain di §2), lalu auto subscribe ke `store-main-channel`.
3. Kasir pilih produk + rasa + qty → masuk keranjang. Setiap perubahan keranjang di-broadcast ke channel realtime → `/display` update otomatis.
4. (Opsional) Kasir input kode voucher → validasi ke Supabase (Edge Function/RPC) → diskon ter-apply, ter-broadcast juga ke display.
5. Kasir klik **Bayar**:
   - Kalau **Cash**: kasir tandai lunas manual, transaksi tersimpan, cart reset.
   - Kalau **QRIS**: sistem generate transaksi Midtrans (QRIS) via Edge Function → QR image di-broadcast ke `/display` (bukan tampil di kasir) → customer scan dari HP-nya. QR ini hanya berlaku **15 menit** (`custom_expiry` di `kasir-checkout`, permintaan owner) — `/display` & modal pembayaran kasir menampilkan countdown; kalau habis sebelum dibayar, event `qr_expired` dibroadcast (timer di `Dashboard.jsx`, bukan di modal, supaya tetap jalan walau modal ditutup kasir), QR di `/display` otomatis hilang, dan Midtrans sendiri akan mengirim webhook `expire` yang menandai order `cancelled` (lihat §6 Modul 7). Kasir wajib klik **Bayar** ulang dari awal untuk transaksi baru.
6. Midtrans kirim webhook ke Edge Function saat pembayaran sukses → status order jadi `paid` → broadcast event "payment_success" ke channel → kedua layar reset ke kosong otomatis, transaksi tersimpan ke `orders`/`order_items`.

### 4.2 Flow Customer Online Pre-Order
1. Customer buka `/` → lihat banner promo & produk → pilih produk, rasa, qty → `/cart`.
2. Di cart bisa input kode voucher.
3. Checkout → isi form (nama, no telp, email) → klik bayar → dialihkan ke Midtrans Snap.
4. Setelah bayar sukses (dikonfirmasi via webhook, bukan redirect saja) → order status `paid`, `order_token` (UUID) dibuat → customer diarahkan ke `/order/:order_token`.
5. Edge Function trigger: kirim email ke customer berisi link `/order/:order_token`, dan kirim email notifikasi ke `settings.notification_email` bahwa ada order baru masuk.
6. Customer datang ke toko, kasir klik tombol "Scan QR Pickup" di `/kasir`, scan QR di halaman `/order/:order_token` milik customer.
7. Sistem cek: order valid? status `paid`? belum `completed`? **belum lewat 1x24 jam sejak dibuat**? (permintaan owner — dihitung dari `created_at`, bukan kolom baru) → kalau semua valid, tandai `completed`, tampilkan sukses ke kasir, dan broadcast event `order_completed` ke `store-main-channel`. Halaman `/order/:order_token` milik customer (kalau tabnya masih terbuka) langsung mendengar event ini dan **otomatis menghapus QR + menampilkan notifikasi "sudah di-scan"**, tanpa customer perlu reload. Kalau sudah pernah di-scan sebelumnya → tampilkan warning "sudah diambil sebelumnya" (mencegah double redeem). Kalau sudah lewat 1x24 jam → warning "QR sudah kadaluarsa", tidak bisa diproses meski masih berstatus `paid`.

### 4.3 Flow Admin
- CRUD produk/banner/voucher langsung ke Supabase via RLS yang hanya izinkan role `admin`.
- Upload gambar produk/banner: frontend minta **presigned URL** dari Edge Function → upload langsung ke R2 dari browser → simpan hanya **URL publik R2** ke kolom `gambar_url` di Postgres (bukan file-nya).
- Laporan penjualan: query `orders` dengan filter tanggal (hari ini/kemarin/custom range), agregasi total via SQL/RPC function di Supabase.

---

## 5. Keamanan (Security) — checklist wajib

1. **RLS (Row Level Security) aktif di semua tabel** — default deny, baru whitelist per role.
   - Public (anon) hanya boleh: `SELECT` produk aktif, `SELECT` banner aktif, `INSERT` order baru (lewat Edge Function, bukan langsung table), validasi voucher lewat RPC (bukan `SELECT` langsung ke tabel voucher supaya kode diskon tidak bisa di-enumerasi).
   - Kasir: akses baca/tulis `orders`, `order_items` yang statusnya sesuai flow kasir.
   - Admin: full akses ke `products`, `banners`, `vouchers`, `profiles`, `settings`.
2. **Payment tidak pernah dipercaya dari client.** Status `paid` hanya boleh diubah dari Edge Function setelah verifikasi **signature key** dari webhook Midtrans, bukan dari request frontend manapun.
3. **Voucher validation server-side.** Persentase diskon dihitung ulang di server (Edge Function/RPC) saat checkout — jangan percaya angka diskon yang dikirim dari frontend.
4. **`order_token` = UUID v4 random**, bukan auto-increment, supaya tidak bisa ditebak/di-iterate orang lain untuk lihat order orang lain.
5. **Rate limiting** pada endpoint publik (create order, validasi voucher, checkout) untuk cegah spam/abuse — bisa pakai Supabase Edge Function + rate limit sederhana (IP-based) atau Cloudflare (kalau domain di-proxy Cloudflare).
6. **R2 upload via presigned URL** — kredensial R2 (Access Key/Secret) **tidak pernah** ada di frontend, hanya di Edge Function (server-side env var).
7. **Auth kasir/admin**: pakai Supabase Auth, password minimal policy standar Supabase, session token disimpan aman (httpOnly kalau memungkinkan / default Supabase client storage), logout jelas ada.
8. **Environment variables**: Supabase anon key boleh publik (memang didesain publik + RLS), tapi **service role key** dan **Midtrans server key** dan **R2 secret key HANYA di Edge Function**, tidak pernah di kode frontend/Netlify env yang ke-bundle ke client.
9. **HTTPS** dipaksa di semua endpoint (Netlify & Supabase sudah default HTTPS).
10. **Input sanitization** di semua form publik (nama, no telp, email) — validasi format, cegah XSS di render ulang data customer.
11. **QR scan verification**: cek status order + flag `sudah_diambil` sebelum accept scan, supaya QR tidak bisa dipakai berkali-kali. Ditambah cek **masa berlaku 1x24 jam** dari `created_at` (permintaan owner, 2026-08-30) — QR yang sudah lewat waktu ditolak walau statusnya masih `paid` & belum pernah di-scan.

---

## 6. Pemecahan Modul (Breakdown Kerja + Definition of Done)

> Urutan disarankan sesuai dependency. Update status di `TODO.md`, bukan di sini.

### Modul 0 — Setup Project
- Init repo, Vite + React + Tailwind, struktur folder, Supabase project, R2 bucket, Midtrans sandbox account, akun Gmail (untuk App Password).
- **DoD**: semua service bisa "Hello World" konek (Supabase query test, R2 upload test file, Midtrans sandbox test transaksi, kirim 1 email test via Gmail SMTP).

### Modul 1 — Auth & Role (Kasir/Admin)
- Supabase Auth + tabel `profiles` + role guard di route frontend.
- **DoD**: bisa login sebagai admin & kasir dengan akses menu berbeda; admin bisa tambah akun kasir baru dari tab "Akun Kasir" di `/admin`.

### Modul 2 — Skema Database & RLS
- Buat semua tabel di §3 + RLS policy sesuai §5.
- **DoD**: query dari anon key hanya bisa akses yang diizinkan (tes manual: coba akses tabel voucher langsung sebagai anon → harus gagal).

### Modul 3 — Manajemen Produk & Upload Gambar (R2)
- CRUD produk di tab "Produk" pada `/admin`, upload gambar via presigned URL ke R2.
- Implementasi: Edge Function `product-image-upload` generate presigned PUT URL (folder-aware: `products`/`banners`, dipakai lagi di Modul 4), browser upload langsung ke R2.
- **DoD**: admin bisa tambah produk baru dengan gambar, gambar tampil di `/` (public) dalam <2 detik load.

### Modul 4 — Manajemen Banner
- CRUD banner di tab "Banner" pada `/admin`, tampil di header `/`.
- Implementasi: reuse Edge Function `product-image-upload` (folder `banners`), banner header di `/` berupa carousel auto-rotate.
- **DoD**: admin tambah/hapus banner, urutan tampil sesuai, banner nonaktif tidak muncul di publik.

### Modul 5 — Kasir Dashboard + Keranjang
- Halaman `/kasir`: pilih produk, rasa, qty, cart logic (tambah/kurang/hapus).
- **DoD**: kasir bisa buat pesanan lengkap sampai total dihitung benar (termasuk kalau ada diskon voucher).

### Modul 6 — Realtime Sync Kasir ↔ Customer Display
- Setup Supabase Realtime Broadcast channel, `/display` subscribe & render mirror dari `/kasir`.
- **DoD**: perubahan apapun di keranjang kasir (tambah/kurang item) muncul di `/display` dalam <1 detik, tanpa perlu refresh.

### Modul 7 — Integrasi Midtrans QRIS (Kasir)
- Edge Function generate transaksi QRIS, tampilkan QR di `/display`, webhook handler update status.
- **DoD**: transaksi test end-to-end: kasir checkout QRIS → QR muncul di display → bayar sandbox → status `paid` → cart reset otomatis di kedua layar.
- **Update (2026-08-30, permintaan owner)**: QR QRIS di `/display` hanya berlaku **15 menit**. `custom_expiry` di-set eksplisit saat `charge` ke Midtrans (bukan mengandalkan default Midtrans), dan `expires_at` (epoch ms) dikembalikan ke frontend supaya `/display` & modal pembayaran kasir bisa menghitung countdown yang sinkron. Kalau 15 menit habis sebelum dibayar: (a) Midtrans mengirim webhook `transaction_status:'expire'`, yang oleh `midtrans-webhook` (tidak diubah) sudah ditandai `orders.status='cancelled'`; (b) di sisi frontend, timer independen di `Dashboard.jsx` (bukan di dalam modal, supaya tetap jalan walau modal ditutup) broadcast event baru `qr_expired` supaya `/display` langsung membersihkan QR-nya sendiri tanpa menunggu webhook. Kasir harus mengulang transaksi (klik "Bayar" lagi) untuk QR baru.

### Modul 8 — Voucher System
- RPC validasi voucher server-side, UI input voucher di kasir & di cart online.
- **DoD**: voucher valid mengurangi total sesuai persen; voucher invalid/nonaktif ditolak dengan pesan jelas.
- **Progres**: RPC `public.validate_voucher(p_code text, p_subtotal numeric)` selesai ditulis di `supabase/migrations/0003_voucher_rpc.sql` — SECURITY DEFINER, cek kode (case-insensitive), `aktif`, `tanggal_expired`, `min_belanja`, hanya mengembalikan `id`/`code`/`persen_diskon` (bukan seluruh baris tabel `vouchers`), dan `EXECUTE` hanya di-grant ke `anon` & `authenticated` — tabel `vouchers` sendiri tetap tidak punya policy `SELECT` untuk non-admin. UI kasir (`CartPanel.jsx`, sejak Modul 5) otomatis aktif begitu RPC ini ada. UI cart online ditambahkan di `CartDrawer.jsx`, dengan state voucher/diskon/total baru di `usePublicCart.js` (pola sama seperti `useCart.js` kasir). Halaman admin tab "Voucher" (`AdminVoucher.jsx`) diisi CRUD penuh. Belum ditest live (perlu jalankan migration di project Supabase asli). **Belum dikerjakan**: rate limiting untuk RPC publik ini (lihat §5.5) — dicatat sebagai follow-up di `TODO.md`, perlu Edge Function/Cloudflare, di luar kemampuan Postgres function saja. Status: **Butuh Review**.

### Modul 9 — Website Publik & Cart Online
- `/`, `/menu`, `/cart` untuk customer online.
- **DoD**: customer bisa browse produk, tambah ke cart, lihat total termasuk voucher, lanjut ke checkout.
- **Progres**: `/` (Home) sudah dirombak jadi landing page lengkap satu halaman — Navbar sticky, `BannerCarousel` (drag di HP, arrow di laptop, autoplay 5 detik), `BusinessInfo`, `ProductSection` (filter kategori + tombol tambah ke keranjang aktif), `AboutUs`, `Footer`. Cart pakai `usePublicCart` (state di `localStorage`, key `ayamku_public_cart_v1`) supaya tidak hilang saat reload — **sengaja dibuat terpisah dari `useCart`** yang dipakai kasir walk-in di `/kasir`, karena dua konteks beda (lihat komentar di `src/features/cart/usePublicCart.js`). Panel keranjang (`CartDrawer`) slide-in dari navbar, sudah bisa tambah/kurang/hapus item dan lihat subtotal. **Belum**: route `/cart` & `/menu` terpisah (saat ini semua digabung ke `/` atas permintaan owner — lihat catatan di §2), input voucher di sisi publik (nunggu Modul 8), dan tombol checkout di `CartDrawer` baru mengarah ke `/checkout` yang masih placeholder (Modul 10). Status: **Berjalan**.

### Modul 10 — Checkout Online + Midtrans + QR Pickup Page
- Form checkout, integrasi Midtrans Snap, generate `order_token`, halaman `/order/:order_token`.
- **DoD**: dari checkout sampai bayar sandbox sukses, customer sampai ke halaman QR unik miliknya, dan order tersimpan status `paid`.
- **Progres**: dikerjakan setelah konfirmasi owner (Snap popup, bukan redirect/QRIS langsung). Edge Function `public-checkout` (anon, tanpa login — insert order `tipe='online'` + `order_items`, harga & voucher dihitung ulang server-side sama seperti `kasir-checkout`, generate `snap_token` via Midtrans Snap Transaction API). Edge Function `get-order` (anon — lookup 1 order berdasarkan `order_token` exact match pakai service role; **bukan** menambah RLS `SELECT` publik ke tabel `orders`, supaya tidak ada cara enumerate/listing order lewat query langsung). `/checkout` load Snap.js dinamis (`loadSnap.js`, berdasar `VITE_MIDTRANS_CLIENT_KEY`/`VITE_MIDTRANS_IS_PRODUCTION`) lalu `snap.pay(token)`; sukses/pending diarahkan ke `/order/:order_token`. Halaman itu poll sekali di awal + subscribe broadcast `payment_success` (channel sama dengan Modul 6/7) supaya auto-update begitu webhook konfirmasi `paid`, filter berdasar `order_id` biar tidak ikut bereaksi ke transaksi walk-in. `midtrans-webhook` (Modul 7) **tidak diubah** — sudah generik per `order_id`, otomatis menangani order online juga. Belum ditest live (perlu deploy 2 Edge Function baru + `VITE_MIDTRANS_CLIENT_KEY` di `.env`). Status: **Butuh Review**.

### Modul 11 — Email Notification (Gmail SMTP)
- Edge Function trigger kirim email link QR ke customer + email notifikasi order baru ke `settings.notification_email`.
- **DoD**: kedua email terkirim otomatis begitu status order jadi `paid`, terlihat di inbox test.
- **Progres**: `supabase/functions/_shared/email.ts` (helper `sendEmail()` pakai Gmail SMTP via `denomailer`, port 465/TLS). Dipanggil dari `midtrans-webhook` (Modul 7) — **bukan** Edge Function terpisah — persis di titik order online berhasil di-update jadi `status='paid'`, karena itu satu-satunya tempat pembayaran benar-benar terkonfirmasi server-side. Dua email dikirim: (1) ke `email` milik order, isi link `/order/:order_token`; (2) ke `settings.notification_email` (kalau sudah diisi admin di tab Pengaturan), isi ringkasan order baru. Keduanya dibungkus try/catch terpisah dari logic update status — gagal kirim email tidak menggagalkan konfirmasi pembayaran. Belum ditest live — perlu: 2-Step Verification aktif di akun Gmail pengirim, generate App Password di https://myaccount.google.com/apppasswords, set secrets `SMTP_USERNAME`/`SMTP_PASSWORD`/`SMTP_FROM_NAME`/`PUBLIC_SITE_URL` di Supabase, redeploy `midtrans-webhook` (`supabase functions deploy midtrans-webhook`), isi `notification_email` di tab Pengaturan `/admin`, lalu tes checkout online sandbox sampai email masuk. Status: **Butuh Review**.

### Modul 12 — Scan QR Pickup (Kasir)
- Tombol "Scan QR Pickup" (modal) di `/kasir` pakai kamera device untuk scan QR, verifikasi & update status jadi `completed`.
- **DoD**: scan QR valid & belum diambil → sukses, tandai completed; scan QR yang sudah completed → tampil warning jelas, tidak bisa diproses ulang.
- **Update (2026-08-30, permintaan owner)**: QR pickup online hanya berlaku **1x24 jam sejak order dibuat** (`created_at`, tidak perlu kolom baru) — scan yang lewat waktu ini ditolak dengan alasan `expired`, walau order masih `paid` & belum pernah di-scan. Begitu scan berhasil, dibroadcast event baru `order_completed` ke `store-main-channel` supaya halaman `/order/:order_token` milik customer (kalau masih terbuka) otomatis menghapus QR-nya & menampilkan notifikasi "sudah di-scan" — **tanpa customer perlu reload**.

### Modul 13 — Laporan Penjualan & Riwayat Pesanan
- Tab "Dashboard" dan "Pesanan" pada `/admin` dengan filter tanggal (hari ini/kemarin/custom range) + total penjualan sesuai filter.
- **DoD**: angka total penjualan cocok dengan jumlah manual dari data transaksi di rentang tanggal yang sama.

### Modul 16 — Halaman Pesanan Online (Kasir)
- Halaman baru `/kasir/pesanan-online` — permintaan owner supaya kasir (bukan cuma admin) bisa lihat riwayat order online: item apa saja, pakai voucher atau tidak (kalau iya kode & persen diskonnya), rincian subtotal/diskon/total, kontak customer (nama/no telp/email), dan status sudah diambil/belum.
- Implementasi: reuse `DateRangeFilter`/`useDateRangeFilter` (Modul 13). File baru `features/orders/onlineOrdersApi.js` — `fetchOnlineOrdersInRange` (query `orders` filter `tipe='online'`, RLS `orders_select_staff` sudah mengizinkan sejak Modul 2, tidak ada perubahan skema), `fetchVoucherInfo` (panggil RPC baru `get_voucher_code`).
- Migration baru `supabase/migrations/0004_voucher_code_lookup_rpc.sql`: RPC `get_voucher_code(p_voucher_id uuid)` — SECURITY DEFINER, dibatasi role admin/kasir via `current_user_role()`, cuma mengembalikan `code` & `persen_diskon` (bukan seluruh baris). Sengaja RPC, bukan tambah policy SELECT langsung ke tabel `vouchers` untuk kasir — supaya kasir tidak bisa enumerasi SEMUA kode voucher yang pernah dibuat admin lewat query langsung (§5.1), cuma bisa lihat punya 1 order yang sedang dia buka.
- Realtime: subscribe ke `store-main-channel`, dengarkan event `order_completed` (dibroadcast `verifyPickup` saat scan QR sukses, Modul 12) & `payment_success` (dibroadcast `midtrans-webhook`, Modul 7/11) — begitu event masuk, baris order yang cocok (`order_id`) di-update langsung di state lokal, badge status berubah tanpa reload. Kalau `order_id` dari event belum ada di list yang sedang ditampilkan (order baru dibuat & langsung dibayar setelah halaman dibuka), di-fetch lewat `fetchOnlineOrderById` (difilter juga ke rentang tanggal yang sedang aktif) lalu di-prepend ke atas list — jadi order baru juga otomatis muncul tanpa reload.
- **DoD**: kasir/admin buka `/kasir/pesanan-online`, lihat list order online pada rentang tanggal terpilih, expand 1 baris → item, kontak, dan info voucher (kalau pakai) tampil benar; kasir scan QR pickup order tsb dari tab lain → badge "Belum diambil" di halaman ini otomatis berubah jadi "Sudah diambil" tanpa reload.
- **Progres**: `AdminDashboard.jsx` (stat card Total Penjualan/Jumlah Transaksi/Rata-rata/Produk Aktif + rincian walk-in vs online, diskon voucher, pending, dibatalkan) dan `AdminPesanan.jsx` (tabel/kartu semua order pada rentang terpilih, expand per baris untuk detail item) diisi penuh. Filter tanggal (`hooks/useDateRangeFilter.js` + `components/admin/DateRangeFilter.jsx`) menyediakan 3 preset sesuai DoD: Hari Ini, Kemarin, Custom Range — dihitung pakai waktu lokal browser lalu dikonversi ISO saat query `orders.created_at` (`features/orders/reportsApi.js`). Data diambil langsung `SELECT` ke tabel `orders`/`order_items` sebagai admin — RLS `orders_select_staff`/`order_items_select_staff` (Modul 2) sudah mengizinkan ini sejak awal, tidak ada perubahan skema/RLS. "Total Penjualan" sengaja hanya menjumlahkan order berstatus `paid`/`completed` (`SALES_STATUSES` di `reportsApi.js`) — `pending` (belum bayar) & `cancelled` (batal/QR QRIS expired) dikecualikan supaya angkanya cocok dengan uang yang benar-benar diterima saat dicek manual. Belum ditest live (perlu data transaksi asli dari Supabase project untuk dicocokkan manual sesuai DoD). Status: **Butuh Review**.

### Modul 14 — UI/UX Polish (Glassmorphism, warna, responsive)
- Terapkan design token (60% merah/30% putih/10% kuning), glassmorphism, memastikan performa ringan (lazy load gambar, code splitting).
- **DoD**: Lighthouse performance score wajar (>80) di halaman publik, semua halaman terasa konsisten secara visual.
- **Progres**: baru dikerjakan untuk halaman publik (`/`), belum untuk `/kasir` & `/admin`.
  - Redesign visual: `.surface-card` (utility baru di `index.css`) dipakai khusus untuk elemen yang jumlahnya banyak di satu layar (card produk) — putih semi-transparan + border tipis, **tanpa** `backdrop-filter`. `.glass` / `.glass-light` / `.glass-nav` (beneran pakai blur) dipertahankan hanya untuk elemen yang sedikit jumlahnya (navbar, cart drawer, business info, about us, footer).
  - Fix performa scroll: `background-attachment: fixed` di `body` dihapus (penyebab utama browser HP repaint seluruh background tiap frame scroll). Blur di `.glass`/`.glass-light`/`.glass-nav` diturunkan dari 16-20px jadi 10px. Navbar sticky-detection diganti dari listener `scroll` (re-render tiap pixel) jadi `IntersectionObserver` (re-render cuma sekali saat kondisi berubah).
  - Banner header: dimensi asli banner **1600×400px** — container carousel pakai `aspect-ratio: 4/1` (bukan tinggi fixed per breakpoint) supaya gambar tidak terpotong aneh di ukuran layar manapun.
  - **Belum**: polish visual & perf yang sama untuk `/kasir` dan `/admin` (menyusul, akan disamakan gaya animasi/gradient-nya dengan `/`). Belum diukur skor Lighthouse resmi. Status: **Berjalan**.

### Modul 17 — Stok Produk (permintaan owner, 2026-08-30)
- Fitur baru di luar breakdown modul asli — **sebelumnya Out of Scope** (`PRD.md` §5), dikonfirmasi masuk MVP sekarang atas permintaan owner langsung di chat (WORKFLOW.md §2 & §6).
- Kolom `stock` (int, default 0, `>= 0`) ditambah ke `products` lewat `supabase/migrations/0005_product_stock.sql`. Dua RPC baru: `update_product_stock(product_id, stock)` (SET manual, dibatasi role admin/kasir lewat `current_user_role()`, dipanggil dari `/kasir` & bisa dipakai `/admin` juga) dan `decrement_product_stock(items jsonb)` + `restore_product_stock(items jsonb)` (service-role-only, dipanggil dari Edge Function `kasir-checkout`/`public-checkout` saat checkout — atomic per panggilan, kalau satu item stoknya kurang, semua pengurangan di panggilan itu rollback, order tidak jadi dibuat).
- Realtime: tabel `products` ditambahkan ke publication `supabase_realtime` (Postgres Changes) — **beda mekanisme** dari sinkronisasi cart kasir↔display yang pakai Broadcast (§0.4). Alasan: dua sumber perubahan stok (edit manual kasir + otomatis lewat checkout server-side) sama-sama otomatis tertangkap kalau dengar langsung dari DB, tidak perlu tiap jalur checkout ikut broadcast manual juga. Hook `hooks/useProductsStockRealtime.js` dipakai di `Home.jsx` (publik) & `KasirDashboard` (kasir).
- Keputusan (dikonfirmasi owner):
  1. Stok otomatis berkurang saat checkout (kasir & online), bukan cuma manual.
  2. Stok 0 → produk TETAP tampil di homepage publik, label "Stok Habis", tombol tambah ke keranjang disabled (bukan hilang dari listing).
  3. Realtime pakai Postgres Changes (bukan broadcast `store-main-channel`).
- **DoD**: kasir ubah stok produk X di `/kasir` → berubah di homepage publik `/` dalam <1 detik tanpa reload; checkout (kasir/online) mengurangi stok sesuai qty; checkout dengan qty > stok tersisa ditolak dengan pesan jelas & tidak membuat order; stok 0 tidak bisa ditambah ke keranjang di manapun (kasir maupun publik).
- **Belum**: job pelepasan stok untuk order online `pending` yang tidak pernah dibayar (stok sudah dipotong saat checkout dibuat, sebelum webhook `paid`) — berpotensi bikin stok "nyangkut" kalau banyak Snap popup ditinggal tanpa bayar. Dicatat sebagai follow-up di `TODO.md`, belum diimplementasi.

### Modul 18 — Security Hardening: Kunci Mutasi `orders` + Fix Restore Stok (permintaan owner, 2026-08-30)
- Hasil security review yang diminta owner setelah Modul 17 selesai. Migration `supabase/migrations/0006_orders_security_hardening.sql`.
- **Temuan #1 (risiko tinggi)**: RLS `orders_update_staff` (Modul 2) row-level saja, tidak membatasi KOLOM — kasir manapun secara teknis bisa `UPDATE orders SET status='paid', total=0` langsung lewat `supabase-js` dari console browser, melewati validasi harga server-side di `kasir-checkout`. Fix: 2 mutasi client-side yang legit dipindah ke RPC SECURITY DEFINER baru — `verify_order_pickup(order_token)` (ganti akses langsung di `ordersApi.js: verifyPickup`) dan `cancel_pending_order(order_id)` (ganti akses langsung di `checkoutApi.js: cancelPendingPayment`) — guard atomic (`status='paid' and sudah_diambil=false` / `status='pending'`) dipertahankan **persis sama** dengan logic RLS lama, semua reason/message dipertahankan 1:1 supaya `ScanQrModal.jsx`/`PaymentModal.jsx` tidak perlu diubah. Policy `orders_update_staff` **dicabut sepenuhnya** — tidak ada lagi jalur UPDATE `orders` langsung dari client manapun; hanya lewat 2 RPC ini (jalan sebagai owner function) atau Edge Function service-role (`kasir-checkout`/`public-checkout`/`midtrans-webhook`, tidak kena RLS sama sekali).
- **Temuan #2 (bug dari Modul 17)**: stok yang sudah dipotong saat order dibuat tidak pernah dikembalikan kalau order berakhir batal/kadaluarsa. Karena `public-checkout` itu endpoint **anon** yang memotong stok sejak order dibuat (bukan baru saat `paid`), tanpa fix ini siapapun bisa checkout berulang kali tanpa pernah bayar untuk menghabiskan stok produk (DoS stok terhadap toko). Fix: `cancel_pending_order` RPC & `midtrans-webhook` (jalur `transaction_status` `deny`/`cancel`/`expire`) sekarang memanggil `restore_product_stock` (Modul 17) begitu status benar-benar berubah jadi `cancelled`. Idempotency dijaga lewat guard `.eq('status', 'pending')` PADA UPDATE ke `cancelled` itu sendiri (bukan kolom flag baru) — kalau order sudah `cancelled` sebelumnya (notifikasi webhook duplikat, hal yang lazim dari Midtrans), UPDATE tidak menemukan baris, restore stok otomatis dilewati, jadi stok tidak pernah direstore dua kali.
- Tidak ada perubahan skema selain mencabut 1 policy (tabel `orders`/`order_items`/`products` sendiri tidak berubah struktur). File yang diubah: `src/features/orders/ordersApi.js`, `src/features/cart/checkoutApi.js`, `supabase/functions/midtrans-webhook/index.ts`; file baru: `supabase/migrations/0006_orders_security_hardening.sql`.
- **DoD**: `supabase.from('orders').update(...)` langsung dari console browser sebagai kasir → ditolak RLS (tidak ada policy UPDATE lagi); batalkan QRIS pending → order `cancelled` & stok kembali ke angka semula; QRIS dibiarkan expire 15 menit tanpa dibayar → webhook `expire` masuk, order `cancelled`, stok ikut kembali; webhook notifikasi duplikat untuk event yang sama → stok HANYA direstore sekali; scan QR pickup tetap berfungsi sama persis di semua kondisi (sukses, sudah diambil, belum bayar, dibatalkan, expired 24 jam) — sekarang lewat RPC, bukan RLS langsung.
- **Belum** (dicatat sebagai temuan risiko menengah, belum dikerjakan di modul ini): (a) CORS `Access-Control-Allow-Origin: '*'` di semua Edge Function, idealnya dibatasi ke origin frontend production; (b) rate limiting untuk endpoint publik (`validate_voucher`, `public-checkout`) — di luar kemampuan RPC Postgres saja, perlu Edge Function middleware/Cloudflare, sudah dicatat sejak Modul 8 di "Bug/Isu Ditemukan" `TODO.md`; (c) tidak ada validasi kekuatan password di `manage-staff` saat bikin akun baru (masih andalkan default Supabase Auth, minimal 6 karakter).

### Modul 18 (lanjutan) — Temuan #5: cabut policy `orders`/`order_items` yang tidak terpakai (2026-08-31)
- Setelah fix di atas, ditemukan 3 policy lain (dari migration 0002) yang **sama-sama tidak dibatasi kolom** dan, setelah dicek ke seluruh `src/`, **tidak pernah dipakai satu pun oleh kode aplikasi** — semua jalur legit sudah lewat Edge Function service role atau RPC: `orders_insert_staff`, `order_items_insert_staff`, `order_items_update_staff`. Tanpa fix, kasir/admin manapun bisa langsung dari console browser insert order palsu berstatus `paid` tanpa lewat `kasir-checkout`, atau ubah `harga_satuan`/`qty`/`subtotal` di `order_items` milik transaksi lama yang sudah selesai (merusak riwayat & laporan penjualan).
- Karena benar-benar tidak terpakai (beda dengan `orders_update_staff` yang punya 2 pemakai legit dan perlu RPC pengganti), fix-nya **cukup cabut ketiga policy**, tidak ada RPC baru. Migration `supabase/migrations/0007_drop_unused_orders_policies.sql`. `orders_select_staff`/`order_items_select_staff` tidak disentuh (kasir dashboard & laporan masih perlu baca semua order).
- **DoD**: insert/update langsung ke `orders`/`order_items` dari console browser sebagai kasir → ditolak RLS; checkout kasir (cash) & online (QRIS) tetap berhasil tanpa perubahan (keduanya lewat service role, tidak kena RLS ini).

### Modul 18 (lanjutan) — Temuan #8: matikan public sign-up di Supabase Auth (2026-08-31)
- Ditemukan saat lanjutan security review: aplikasi tidak punya halaman "Daftar" (staff cuma dibuat admin lewat `manage-staff`), tapi kalau setting **"Allow new users to sign up"** di Supabase Auth (Providers → Email) masih menyala (default Supabase), siapapun tetap bisa bikin akun `auth.users` langsung lewat Auth API pakai anon key (yang memang publik di bundle JS) — bukan lewat UI aplikasi.
- **Bukan celah ke data**: tidak ada trigger yang otomatis bikin baris `profiles` untuk akun begini, dan semua RLS/RPC cek role dari `profiles` (default `null` kalau tidak ada baris) — jadi akun hasil self-signup ini tidak dapat akses apapun. Risikonya murni penyalahgunaan (spam pembuatan akun / makan kuota email konfirmasi Supabase), bukan kebocoran data.
- **Bukan perubahan kode** — murni toggle di Supabase Dashboard (Authentication → Providers → Email → matikan "Allow new users to sign up"), dilakukan manual oleh owner. Login staff yang sudah ada (`signInWithPassword`) & pembuatan staff baru lewat `manage-staff` (`admin.createUser()`, service role) TIDAK terpengaruh — keduanya tidak lewat jalur public signup yang dimatikan.
- Status: **dikonfirmasi dimatikan owner (2026-08-31)**.

### Modul 15 — Testing & Deploy
- Testing end-to-end semua flow (manual + kalau ada waktu, automated smoke test), deploy Netlify + Supabase production + R2 production + Midtrans production keys.
- **DoD**: seluruh flow di PRD berjalan mulus di environment production dengan data & transaksi nyata (bisa nominal kecil untuk uji).

---

## 7. Hal yang Perlu Keputusan Owner Sebelum/Selama Development
- Konfirmasi nama brand final (untuk branding, domain, email pengirim).
- ~~Konfirmasi provider email transaksional~~ **Sudah diputuskan: Gmail SMTP + App Password** (lihat §0.2) karena belum ada domain.
- Konfirmasi apakah butuh multi-counter kasir di masa depan (mempengaruhi desain channel realtime).
- Konfirmasi metode pembayaran selain QRIS yang mau diaktifkan di Midtrans (transfer bank, e-wallet, dll).
- Konfirmasi kebijakan voucher: boleh gabung banyak voucher sekaligus atau hanya 1 per transaksi (asumsi default: **1 voucher per transaksi**).
