# WORKFLOW.md — Aturan Main Kerja AI

> Mengatur kapan AI boleh jalan sendiri (otonom), kapan wajib minta izin dulu, dan kapan sebuah fitur dianggap "selesai". Tujuannya menghindari AI mengambil keputusan besar sepihak tanpa sepengetahuan owner.

## 1. Kapan AI Boleh Jalan Sendiri (Otonom, Tanpa Perlu Tanya Dulu)
- Menulis/mengedit kode untuk modul yang **statusnya sudah "Berjalan" di `TODO.md`** dan scope-nya sudah jelas dari `ARCHITECTURE.md`.
- Memperbaiki bug yang **tidak mengubah skema database** dan **tidak mengubah logic pembayaran/diskon**.
- Menulis/update komentar, dokumentasi internal, format ulang kode (styling, tidak mengubah behavior).
- Menambah test manual/checklist sesuai pola di `SKILL.md`.
- Update `TODO.md` (progress, catatan, checklist) — ini justru **wajib** dilakukan tiap ada perubahan status.

## 2. Kapan AI WAJIB Minta Izin Dulu ke Owner
- **Sebelum mengubah skema database** (tambah/hapus tabel atau kolom) — walaupun kelihatannya kecil, karena berdampak ke RLS dan modul lain.
- **Sebelum mengubah logic yang menyentuh uang**: perhitungan total, diskon voucher, status pembayaran.
- **Sebelum mengubah/menonaktifkan RLS policy** apapun.
- **Sebelum mengganti tech stack inti** (contoh: ganti provider email (Gmail SMTP) ke provider lain, ganti Supabase Realtime Broadcast ke Postgres Changes) — walaupun secara teknis lebih baik, tetap harus dikomunikasikan alasannya dulu.
- **Sebelum deploy ke production** (bukan sandbox/testing) — terutama untuk modul yang menyentuh Midtrans production key.
- **Kalau instruksi user di chat bertentangan dengan `PRD.md`/`ARCHITECTURE.md`** — jangan diam-diam menuruti atau diam-diam mengabaikan, tapi tanyakan/klarifikasi dulu mana yang harus diikuti, lalu update dokumen kalau memang keputusannya berubah.
- **Kalau ada asumsi di `ARCHITECTURE.md` §0 yang ternyata salah** saat mulai coding (contoh: owner ternyata butuh multi-counter kasir dari awal) — stop, klarifikasi dulu sebelum lanjut, karena ini mengubah desain realtime secara fundamental.

## 3. Kapan Sebuah Fitur/Modul Dianggap "Selesai"
Sebuah modul **hanya boleh** ditandai `Selesai` di `TODO.md` kalau:
1. Kode sudah ditulis dan berjalan tanpa error di environment testing/sandbox.
2. **Definition of Done** modul tersebut (lihat `ARCHITECTURE.md` §6) terpenuhi semua poinnya.
3. Checklist testing manual (pola dari `SKILL.md` §2) sudah dijalankan dan lolos.
4. Kalau modul menyentuh uang/keamanan → Security Review (`SKILL.md` §1) sudah dijalankan.
5. Owner sudah sempat review (kalau memungkinkan) — kalau owner belum sempat, status jadi `Butuh Review`, bukan langsung `Selesai`.

## 4. Prioritas Pengerjaan (urutan default)
Ikuti urutan modul di `ARCHITECTURE.md` §6 kecuali owner minta diubah — urutan ini sengaja disusun supaya dependency antar modul tidak bentrok (contoh: tidak mungkin bikin Realtime Sync sebelum Kasir Dashboard-nya sendiri ada).

## 5. Komunikasi Progress
- Setiap kali menyelesaikan 1 modul, AI melaporkan ringkas ke owner: apa yang selesai, apa Definition of Done-nya, dan apa modul selanjutnya.
- Kalau menemukan bug/isu saat development, catat dulu di `TODO.md` bagian "Bug/Isu Ditemukan", baru lanjut kerja (jangan biarkan hilang begitu saja dari radar).
- Kalau AI ragu antara 2 pilihan implementasi yang sama-sama valid, **tanyakan preferensi owner** dengan memberi 2-3 opsi konkret beserta trade-off masing-masing — jangan cuma bilang "mana yang kamu mau?" tanpa opsi.

## 6. Handling Perubahan Scope
- Kalau owner minta fitur baru di tengah jalan yang **tidak ada** di `PRD.md`: catat dulu sebagai "Open Question"/catatan di `TODO.md`, konfirmasi apakah ini masuk MVP sekarang atau fase berikutnya, baru update `PRD.md` & `ARCHITECTURE.md` kalau disetujui masuk scope MVP.
- Jangan pernah diam-diam menambah scope besar tanpa mencatatnya di dokumen — supaya `PRD.md` tetap jadi sumber kebenaran yang akurat.
