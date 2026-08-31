# AyamKu — Kasir Dual-Screen + Website Pre-Order

Sistem kasir toko fried chicken (dual-screen kasir/display, QRIS via Midtrans) + website pre-order online. Frontend React + Vite, backend Supabase (Postgres + Auth + Realtime + Edge Functions), gambar di Cloudflare R2.

Dokumen lengkap ada di folder `documentation/`: `PRD.md` (requirement), `ARCHITECTURE.md` (desain teknis & riwayat tiap modul), `AGENTS.md`/`CLAUDE.md` (aturan kerja AI di project ini), `TODO.md` (status & changelog per modul — **sumber kebenaran paling update**, lebih detail dari ringkasan status di bawah), `SKILL.md`, `WORKFLOW.md`.

## Struktur singkat
- `src/` — frontend React (Vite).
- `supabase/migrations/` — riwayat perubahan skema database, urut (`0001` → `0007` dst.), masing-masing dengan komentar konteks kenapa perubahan itu dibuat.
- `supabase/schema.sql` — **gabungan semua migration jadi satu file**, dipakai untuk setup cepat project Supabase baru dari nol (lihat langkah di bawah). Kalau ada migration baru, file ini di-generate ulang dari `migrations/*.sql` terbaru.
- `supabase/functions/` — Edge Functions (Deno), tiap folder = satu function. `_shared/` isinya helper yang dipakai bareng (CORS, kirim email).

---

## Setup dari Nol (clone repo ini → jalan di Supabase project sendiri)

Ikuti urutan ini persis — beberapa langkah saling bergantung (mis. Edge Function butuh secret yang baru ada setelah langkah tertentu).

### 1. Clone & install
```bash
git clone https://github.com/clainenxx/Fried-Chicken
cd ayamkuc
npm install
```

### 2. Buat project Supabase baru
Buat project baru di [supabase.com/dashboard](https://supabase.com/dashboard) (region Singapore disarankan untuk latensi ke Indonesia). Catat **Project URL** dan **anon public key**-nya (Settings → API) — dipakai di langkah 3 & 5.

### 3. Jalankan schema database
Buka **SQL Editor** di dashboard Supabase project baru Anda → New Query → tempel **seluruh isi** `supabase/schema.sql` → Run.

Ini akan membuat semua tabel (`profiles`, `products`, `banners`, `vouchers`, `settings`, `orders`, `order_items`, `payment_transactions`), RLS policy, function/RPC (`current_user_role`, `validate_voucher`, `update_product_stock`, `decrement_product_stock`, `cancel_pending_order`, `verify_order_pickup`, dll.), trigger, index, dan mendaftarkan tabel `products` ke Realtime publication — persis seperti hasil `supabase db push` di project asli.

> Sudah punya Supabase CLI dan lebih suka cara itu? Jalankan `supabase link --project-ref https://github.com/clainenxx/Fried-Chicken` lalu `supabase db push` — ini menjalankan file-file di `supabase/migrations/` satu-satu dengan tracking versi (lebih rapi untuk perubahan selanjutnya). `schema.sql` adalah alternatif kalau Anda cukup pakai browser saja.

### 4. Deploy Edge Functions
Perlu [Supabase CLI](https://supabase.com/docs/guides/cli) ter-install & login (`supabase login`), lalu:
```bash
supabase link --project-ref https://github.com/clainenxx/Fried-Chicken
supabase functions deploy kasir-checkout public-checkout midtrans-webhook manage-staff product-image-upload get-order
```
`midtrans-webhook` butuh verifikasi JWT dimatikan khusus function itu — pastikan `supabase/config.toml` (`[functions.midtrans-webhook] verify_jwt = false`) ikut ter-push, atau set manual lewat Dashboard → Edge Functions → `midtrans-webhook` → Settings.

### 5. Set Edge Function secrets
Di Dashboard → **Edge Functions → Secrets** (berlaku untuk semua function), isi:

| Secret | Wajib untuk | Keterangan |
|---|---|---|
| `SUPABASE_URL` | semua | otomatis tersedia, tidak perlu diisi manual |
| `SUPABASE_ANON_KEY` | semua | otomatis tersedia |
| `SUPABASE_SERVICE_ROLE_KEY` | semua | **wajib diisi manual** — Settings → API → `service_role` key. JANGAN pernah taruh di frontend/`.env` |
| `ALLOWED_ORIGIN` | semua (opsional) | domain frontend production Anda, mis. `https://ayamkuc.netlify.app` (pakai `https://`, tanpa trailing slash). Kalau belum diisi, fallback ke `*` (semua function tetap jalan, tapi CORS tidak dibatasi — isi ini begitu domain production sudah ada) |
| `MIDTRANS_SERVER_KEY` | `kasir-checkout`, `public-checkout`, `midtrans-webhook` | dari [Midtrans Dashboard](https://dashboard.midtrans.com) (sandbox dulu untuk testing) |
| `MIDTRANS_IS_PRODUCTION` | sama seperti atas | `"true"`/`"false"`, default sandbox kalau kosong |
| `PUBLIC_SITE_URL` | `midtrans-webhook` | URL frontend production (untuk link `/order/:token` di email), mis. `https://ayamkuc.netlify.app` (tanpa trailing slash) |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` | `product-image-upload` | dari [Cloudflare R2](https://dash.cloudflare.com) — buat bucket + API token dulu. **Hindari** domain default `pub-xxxx.r2.dev` (sering diblokir ISP Indonesia), pakai custom domain atau Cloudflare Worker sebagai proxy |
| `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_NAME` | `midtrans-webhook` (opsional) | Gmail SMTP + [App Password](https://myaccount.google.com/apppasswords) (16 karakter, bukan password Gmail biasa, butuh 2-Step Verification aktif). Kalau tidak diisi, email tidak dikirim tapi checkout/pembayaran tetap jalan normal (lihat komentar di `supabase/functions/_shared/email.ts`) |

Setelah mengisi/mengubah secrets, redeploy function yang relevan supaya secret terbaru terbaca (`supabase functions deploy <nama-function>`).

### 6. Bootstrap admin pertama
Tidak ada halaman "Daftar" di aplikasi ini (staff cuma bisa dibuat admin yang sudah login) — jadi admin pertama harus dibuat manual, sekali saja:
1. Dashboard → Authentication → Users → **Add user** → isi email & password, centang **"Auto Confirm User"**.
2. Copy **UID** user yang baru dibuat.
3. Di SQL Editor, jalankan (ganti value sesuai):
   ```sql
   insert into public.profiles (id, full_name, email, role)
   values ('<UID-dari-langkah-2>', 'Nama Admin', 'admin@ayamku.com', 'admin');
   ```
4. Sekaligus, di Authentication → **Sign In / Providers → Email**, matikan **"Allow new users to sign up"** — aplikasi ini tidak butuh self-registration publik (lihat `doucmentation/ARCHITECTURE.md` §6 Modul 18 temuan #8).

Setelah ini, admin bisa login ke `/admin/login` dan menambah kasir/admin lain lewat halaman `/admin/kasir` secara normal (tidak perlu SQL manual lagi).

### 7. Setup environment frontend
```bash
cp .env.example .env
```
Isi `.env` dengan **Project URL** & **anon public key** dari langkah 2, plus Midtrans client key (Dashboard Midtrans → Settings → Access Keys, bukan server key) dan `VITE_R2_PUBLIC_BASE_URL` (sama nilainya dengan `R2_PUBLIC_BASE_URL` di langkah 5 — env Vite terpisah dari secrets Edge Function, jadi harus diisi dua tempat).

### 8. Jalankan
```bash
npm run dev
```
Login admin di `/admin/login` pakai akun dari langkah 6, tambah produk & banner dulu, baru fitur kasir (`/kasir`) & website publik (`/`) bisa dites end-to-end.

### 9. Konfigurasi tambahan di Midtrans Dashboard
Set **Payment Notification URL** ke `https://<project-ref>.supabase.co/functions/v1/midtrans-webhook` (Settings → Configuration) — ini yang membuat status pembayaran QRIS ter-update otomatis. Tanpa ini, order akan menggantung di status `pending` walau customer sudah bayar.

---

## Menjalankan project (development, project Supabase sudah pernah di-setup)

```bash
npm install
cp .env.example .env   # lalu isi dengan value asli dari Supabase/Midtrans/R2
npm run dev
```

Kalau ada migration baru yang belum jalan di project Supabase Anda: `supabase db push` (kalau pakai CLI), atau jalankan file migration baru itu satu-satu manual lewat SQL Editor sesuai urutan nomornya.

## Status
Lihat `documentation/TODO.md` untuk status & changelog lengkap per modul (source of truth, selalu paling update). Ringkasannya: fitur inti — auth & role, manajemen produk/banner/voucher, kasir dual-screen + realtime sync ke display, integrasi QRIS Midtrans, stok produk realtime, website publik + pre-order online, scan QR pickup — sudah selesai dari sisi kode dan sudah melalui security hardening (lihat `documentation/ARCHITECTURE.md` §6 Modul 18). Sebagian besar **belum ditest live** end-to-end di project Supabase production sungguhan (hanya dicek sintaks) — jalankan checklist testing manual di tiap migration & `documentation/WORKFLOW.md` §3 sebelum dipakai untuk transaksi asli.
