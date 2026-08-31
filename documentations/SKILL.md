# SKILL.md — Prompt Pattern yang Sering Dipakai Ulang

> Kumpulan pola prompt untuk tugas yang berulang di proyek ini (testing, security review, refactor, dsb). Tujuannya supaya tidak perlu tulis ulang instruksi yang sama tiap sesi baru — tinggal rujuk bagian ini.

## 1. Security Review (sebelum deploy modul apapun yang menyentuh uang/data customer)
Prompt pattern:
```
Review modul [nama modul] terhadap checklist keamanan di ARCHITECTURE.md §5.
Khusus cek:
1. Apakah ada data sensitif (harga, diskon, status pembayaran) yang dipercaya
   langsung dari input client tanpa validasi ulang di server?
2. Apakah RLS policy tabel yang dipakai modul ini sudah default-deny lalu
   whitelist per role (bukan sebaliknya)?
3. Apakah ada credential/API key yang bocor ke kode frontend (/src)?
4. Kalau ada endpoint publik (anon), apakah rawan enumerasi/abuse
   (contoh: bisa tebak voucher code, bisa tebak order_token orang lain)?
Laporkan temuan sebagai list, urutkan dari risiko paling tinggi.
```

## 2. Testing Manual End-to-End (sebelum tandai modul "Selesai" di TODO.md)
Prompt pattern:
```
Buat checklist testing manual untuk modul [nama modul], mengacu ke
Definition of Done di ARCHITECTURE.md §6. Format checklist:
- [ ] Skenario normal (happy path)
- [ ] Skenario gagal/edge case (contoh: voucher expired, QR sudah discan,
      koneksi realtime putus di tengah transaksi)
- [ ] Skenario keamanan (contoh: coba akses endpoint sebagai role yang salah)
Jangan tandai modul selesai di TODO.md sebelum semua checklist ini lolos.
```

## 3. Refactor Komponen/Fungsi
Prompt pattern:
```
Refactor [nama file/fungsi] tanpa mengubah behavior yang sudah benar.
Fokus:
1. Pecah kalau ada tanggung jawab ganda dalam satu file/fungsi.
2. Pastikan tidak ada logic uang/diskon yang duplikat antara frontend dan
   Edge Function (kalau ada, jadikan sumber kebenaran tunggal di server).
3. Update komentar kalau ada yang jadi tidak relevan setelah refactor.
Setelah refactor, jalankan ulang checklist testing manual modul terkait.
```

## 4. Menambah Fitur Baru ke Modul yang Sudah Ada
Prompt pattern:
```
Sebelum menambah [nama fitur baru] ke modul [nama modul]:
1. Cek apakah ini mengubah skema database (ARCHITECTURE.md §3) — kalau ya,
   update dokumen itu juga, jangan cuma ubah migration.
2. Cek apakah menyentuh RLS policy yang sudah ada — re-review §5.
3. Update TODO.md: tambah baris baru atau ubah status modul terkait jadi
   "Berjalan" sebelum mulai coding.
```

## 5. Debug Payment/Webhook Midtrans
Prompt pattern:
```
Debug masalah pembayaran Midtrans di [order_id/transaction_id]:
1. Cek log Edge Function `midtrans-webhook` — apakah webhook diterima?
2. Cek signature key verification — apakah lolos atau gagal?
3. Cek status di tabel `payment_transactions` (raw_payload) vs status di
   `orders` — apakah sinkron?
4. Jangan pernah "paksa" ubah status order jadi paid secara manual dari
   frontend/client — kalau perlu koreksi manual, lakukan lewat SQL langsung
   di Supabase dashboard oleh admin, dan catat di TODO.md sebagai isu.
```

## 6. Review Sebelum Deploy ke Production
Prompt pattern:
```
Sebelum deploy modul [nama modul] ke production:
1. Pastikan semua environment variable production (Midtrans production key,
   R2 production credentials, Supabase production project) sudah benar,
   bukan masih sandbox/testing.
2. Jalankan Security Review (§1) dan Testing Manual (§2) sekali lagi.
3. Update status modul di TODO.md jadi "Selesai" hanya setelah kedua hal
   di atas lolos.
```
