-- ============================================================================
-- Modul 8: Voucher System — RPC validasi voucher server-side
-- Ref: PRD.md §4.1/§4.2, ARCHITECTURE.md §3 (tabel vouchers), §5.1 & §5.3
--      (security), §6 Modul 8 (Definition of Done)
-- ============================================================================

-- Kenapa RPC, bukan SELECT langsung: tabel `vouchers` sengaja TIDAK punya
-- policy SELECT untuk anon/kasir (lihat 0002_schema_and_rls.sql), supaya kode
-- voucher tidak bisa di-enumerasi (coba tebak semua kombinasi lewat query).
-- Function ini SECURITY DEFINER supaya bisa baca tabel `vouchers` walau
-- pemanggilnya (anon/kasir) tidak punya akses SELECT langsung, tapi hanya
-- mengembalikan field yang memang perlu ditampilkan ke user (id, code,
-- persen_diskon) — bukan seluruh baris.
create or replace function public.validate_voucher(p_code text, p_subtotal numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v record;
begin
  if p_code is null or trim(p_code) = '' then
    return jsonb_build_object('valid', false, 'message', 'Masukkan kode voucher terlebih dahulu.');
  end if;

  if p_subtotal is null or p_subtotal < 0 then
    return jsonb_build_object('valid', false, 'message', 'Keranjang belum valid untuk pakai voucher.');
  end if;

  -- Case-insensitive match: kasir/customer tidak perlu ketik persis besar-kecil huruf.
  select * into v
  from public.vouchers
  where upper(code) = upper(trim(p_code))
  limit 1;

  if not found then
    return jsonb_build_object('valid', false, 'message', 'Kode voucher tidak ditemukan.');
  end if;

  if not v.aktif then
    return jsonb_build_object('valid', false, 'message', 'Kode voucher sudah tidak aktif.');
  end if;

  if v.tanggal_expired is not null and v.tanggal_expired < now() then
    return jsonb_build_object('valid', false, 'message', 'Kode voucher sudah kedaluwarsa.');
  end if;

  if p_subtotal < v.min_belanja then
    return jsonb_build_object(
      'valid', false,
      'message', 'Belanja belum mencapai minimal untuk pakai voucher ini.'
    );
  end if;

  return jsonb_build_object(
    'valid', true,
    'id', v.id,
    'code', v.code,
    'persen_diskon', v.persen_diskon,
    'message', 'Voucher valid.'
  );
end;
$$;

-- Publik (anon — dipakai cart online sebelum customer login apapun) dan
-- authenticated (kasir/admin) boleh EXECUTE function ini. Ini AMAN karena:
-- 1. Function hanya mengembalikan hasil valid/invalid + persen diskon,
--    bukan daftar/isi tabel vouchers.
-- 2. Tidak ada cara mengiterasi semua kode lewat function ini selain
--    tebak-satu-satu (brute force) — mitigasi lanjut (rate limiting per IP
--    di endpoint publik) dicatat sebagai follow-up di TODO.md sesuai
--    ARCHITECTURE.md §5.5, karena rate limiting perlu dilakukan di layer
--    Edge Function/Cloudflare, bukan di Postgres function ini.
revoke all on function public.validate_voucher(text, numeric) from public;
grant execute on function public.validate_voucher(text, numeric) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- Testing manual (checklist DoD, ARCHITECTURE.md §6 Modul 8 & SKILL.md §2):
-- 1. select validate_voucher('KODE_AKTIF', 50000);              -> valid:true
-- 2. select validate_voucher('kode_aktif', 50000);              -> valid:true (case-insensitive)
-- 3. select validate_voucher('KODE_NONAKTIF', 50000);           -> valid:false, "tidak aktif"
-- 4. select validate_voucher('KODE_EXPIRED', 50000);            -> valid:false, "kedaluwarsa"
-- 5. select validate_voucher('KODE_MIN_BELANJA_100K', 50000);   -> valid:false, "minimal"
-- 6. select validate_voucher('TIDAK_ADA', 50000);               -> valid:false, "tidak ditemukan"
-- 7. Sebagai anon key: select * from vouchers;                  -> harus tetap gagal (RLS),
--    RPC ini tidak membuka akses SELECT langsung ke tabel.
-- ============================================================================
