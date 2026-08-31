-- fix_r2_domain.sql
-- Jalankan SEKALI secara manual di Supabase Dashboard -> SQL Editor
-- (bukan migration otomatis, karena ini one-off data fix, bukan perubahan skema).
--
-- Tujuan: ganti semua gambar_url yang masih pakai domain default R2 (pub-xxxx.r2.dev,
-- yang sering diblokir ISP Indonesia tanpa VPN) menjadi domain Cloudflare Worker
-- yang sudah di-bind ke bucket R2.
--
-- GANTI dua value di bawah sesuai domain kamu sendiri sebelum menjalankan.

update public.products
set gambar_url = replace(
  gambar_url,
  'https://pub-5d692d50417548cf90fe8670efd15c12.r2.dev',
  'https://friedchicken.sycledark.workers.dev'
)
where gambar_url like 'https://pub-5d692d50417548cf90fe8670efd15c12.r2.dev%';

update public.banners
set gambar_url = replace(
  gambar_url,
  'https://pub-5d692d50417548cf90fe8670efd15c12.r2.dev',
  'https://friedchicken.sycledark.workers.dev'
)
where gambar_url like 'https://pub-5d692d50417548cf90fe8670efd15c12.r2.dev%';

-- Cek hasilnya:
-- select id, gambar_url from public.products;
-- select id, gambar_url from public.banners;
