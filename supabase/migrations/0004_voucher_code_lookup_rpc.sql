-- ============================================================================
-- Modul 14 (baru): Page "Pesanan Online" untuk kasir (/kasir/pesanan-online)
-- Ref: permintaan owner 2026-08-30 — kasir perlu lihat history order online:
-- item apa saja, pakai voucher atau tidak (kalau iya kodenya apa & diskonnya
-- berapa), nama/email/no telp customer, dan status sudah di-scan/diambil atau
-- belum.
-- ============================================================================

-- Kenapa RPC, bukan tambah policy SELECT langsung ke tabel `vouchers` untuk
-- role kasir: tabel `vouchers` SENGAJA tidak punya policy SELECT untuk non-admin
-- (lihat 0002_schema_and_rls.sql & komentar di 0003_voucher_rpc.sql), supaya
-- kode voucher tidak bisa di-enumerasi lewat query langsung. Kalau kasir diberi
-- SELECT penuh ke tabel ini, kasir jadi bisa list SEMUA kode voucher yang
-- pernah dibuat admin (termasuk yang belum aktif/expired), bukan cuma milik
-- order yang sedang dia lihat — itu kebocoran informasi yang tidak perlu.
--
-- Function ini SECURITY DEFINER, hanya mengembalikan `code` & `persen_diskon`
-- (bukan seluruh baris), dan hanya untuk role staff (admin/kasir) — pola sama
-- persis dengan `validate_voucher` di 0003_voucher_rpc.sql.
create or replace function public.get_voucher_code(p_voucher_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v record;
begin
  if public.current_user_role() not in ('admin', 'kasir') then
    return jsonb_build_object('found', false);
  end if;

  if p_voucher_id is null then
    return jsonb_build_object('found', false);
  end if;

  select code, persen_diskon into v
  from public.vouchers
  where id = p_voucher_id;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  return jsonb_build_object('found', true, 'code', v.code, 'persen_diskon', v.persen_diskon);
end;
$$;

grant execute on function public.get_voucher_code(uuid) to authenticated;
