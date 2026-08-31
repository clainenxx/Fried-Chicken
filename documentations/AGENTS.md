# AGENTS.md — Panduan Kerja untuk AI (Coding Agent)

> File ini dibaca AI (Claude Code atau agent lain) sebelum menulis kode. Tes sederhana untuk isi file ini: **"bisakah developer lain memahami apa yang saya tulis di sini?"** Kalau ada instruksi yang cuma AI mengerti tapi manusia bingung, tulis ulang.

## 1. Konteks Proyek
Baca `PRD.md` dan `ARCHITECTURE.md` dulu sebelum menyentuh kode apapun. Semua keputusan implementasi harus konsisten dengan kedua dokumen itu. Kalau ada instruksi user yang bertentangan dengan PRD/Architecture, **tanya dulu**, jangan asumsi sendiri (lihat `WORKFLOW.md` §Kapan Harus Bertanya).

## 2. Tech Stack (jangan diganti tanpa persetujuan eksplisit)
- Frontend: React + Vite, Tailwind CSS, deploy Netlify.
- Backend: Supabase (Postgres + Auth + Realtime + Edge Functions).
- Storage gambar: Cloudflare R2 (bukan Supabase Storage).
- Payment: Midtrans.
- Email: Gmail SMTP + App Password via `denomailer` (lihat keputusan di `ARCHITECTURE.md` §0.2).

## 3. Struktur Folder (standar yang diikuti)
```
/src
  /pages          -> satu file per route (Kasir.jsx, Display.jsx, AdminDashboard.jsx, dst.)
  /components      -> komponen reusable (Button, Card, ProductCard, VoucherInput, dst.)
  /features        -> logic per domain (cart/, orders/, products/, vouchers/, auth/)
  /lib             -> supabaseClient.js, r2Client.js, midtransClient.js, realtime.js
  /hooks           -> custom hooks (useCart, useRealtimeCart, useAuth, dst.)
  /styles          -> tailwind config, design tokens (warna, glassmorphism utility)
/supabase
  /functions       -> Edge Functions (midtrans-webhook, generate-upload-url, send-email, validate-voucher, dst.)
  /migrations      -> SQL migration files (schema + RLS policy)
```

## 4. Coding Style & Best Practice
- Bahasa kode/variabel: **Inggris** (nama variabel, function, file). Komentar & pesan UI ke user: **Bahasa Indonesia**.
- Komponen React: functional component + hooks, hindari class component.
- Satu file = satu tanggung jawab jelas. Kalau file mulai >250 baris, pertimbangkan pecah jadi sub-komponen.
- Semua environment variable rahasia (Midtrans server key, R2 secret, Supabase service role key) **hanya** boleh dipakai di `/supabase/functions` (Edge Functions), **tidak pernah** di kode `/src` (frontend) yang di-bundle ke browser.
- Semua akses ke Supabase dari frontend pakai **anon key** + mengandalkan RLS, bukan service role key.
- Setiap fungsi yang menyentuh uang (total, diskon, harga) harus punya validasi ulang di server (Edge Function/RPC), tidak boleh percaya 100% angka dari frontend.
- Gaya komentar: jelaskan **kenapa**, bukan **apa** (kode sudah jelas menjelaskan "apa"). Contoh baik: `// pakai UUID biar order_token tidak bisa ditebak/di-enumerasi`.
- Format commit message: `[modul] deskripsi singkat` — contoh: `[kasir] tambah logic reset cart setelah payment sukses`.

## 5. Format Test (kalau menulis test)
- Nama file test: `NamaFile.test.jsx` bersebelahan dengan file yang dites.
- Struktur: `describe("NamaKomponen/Fungsi")` → `it("harus melakukan X ketika Y")`.
- Prioritas testing: logic keranjang (perhitungan total, diskon voucher), validasi webhook Midtrans, RLS policy (test manual query sebagai role berbeda).
- Untuk MVP, test manual end-to-end (checklist di `TODO.md`) cukup; automated test jadi nice-to-have kalau waktu memungkinkan — prioritaskan RLS & payment logic dulu kalau mau nulis automated test.

## 6. Larangan / Hal yang Tidak Boleh Dilakukan AI Tanpa Izin
- Jangan ubah tech stack inti (React/Vite/Netlify/Supabase/R2/Midtrans) tanpa konfirmasi user.
- Jangan hardcode credentials/API key apapun di kode — selalu lewat environment variable.
- Jangan nonaktifkan RLS "sementara untuk testing" lalu lupa aktifkan lagi — kalau perlu nonaktifkan untuk debug lokal, catat di `TODO.md` sebagai reminder eksplisit.
- Jangan buat tabel/kolom baru di luar skema `ARCHITECTURE.md` §3 tanpa update dokumen itu juga (dokumentasi harus selalu sinkron dengan kode).

## 7. Referensi Silang Dokumen
- Kebutuhan produk & fitur → `PRD.md`
- Detail teknis, skema DB, flow, security checklist → `ARCHITECTURE.md`
- Status pengerjaan tiap modul → `TODO.md`
- Prompt pattern berulang (security review, refactor, testing) → `SKILL.md`
- Aturan main kerja (izin, otonomi, definisi "selesai") → `WORKFLOW.md`
