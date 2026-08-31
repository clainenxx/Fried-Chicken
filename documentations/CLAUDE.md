# CLAUDE.md

> Proyek ini memakai **`AGENTS.md`** sebagai sumber utama instruksi kerja untuk AI coding agent (struktur folder, coding style, larangan, referensi dokumen). **Baca `AGENTS.md` dulu** — file ini hanya berisi tambahan yang spesifik untuk Claude/Claude Code, supaya tidak ada duplikasi yang bisa "kadaluarsa" saat salah satu file diupdate tapi yang lain lupa diupdate.

## Tambahan Khusus Claude Code

1. **Urutan baca dokumen di awal sesi baru**: `PRD.md` → `ARCHITECTURE.md` → `AGENTS.md` → `TODO.md` (untuk tahu progres terakhir) → baru mulai kerja sesuai `WORKFLOW.md`.
2. **Gunakan skill lokal (`/mnt/skills`) yang relevan** setiap kali membuat file dokumen (docx/pdf) atau bekerja dengan file upload — proyek ini sendiri outputnya kode & markdown, jadi skill dokumen biasanya tidak dipakai kecuali diminta laporan dalam format Word/PDF.
3. **Sebelum menandai modul selesai di `TODO.md`**, jalankan checklist Definition of Done dari `ARCHITECTURE.md` §6 untuk modul terkait — jangan tandai selesai hanya karena kode sudah ditulis, tapi karena kriteria selesainya terpenuhi.
4. **Kalau ragu antara "jalan sendiri" atau "tanya user"**, ikuti aturan di `WORKFLOW.md` §Kapan Harus Minta Izin — defaultnya untuk hal yang menyentuh uang/keamanan/skema database, selalu konfirmasi dulu.
5. File ini boleh berisi hampir apa saja tambahan spesifik AI selama tetap bisa dipahami manusia lain (developer non-AI) yang baca project ini — kalau tidak, taruh di `AGENTS.md` saja supaya konsisten.
