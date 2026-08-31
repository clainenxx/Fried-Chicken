-- ============================================================================
-- Modul 17: Stok Produk (permintaan owner, 2026-08-30)
-- Ref: ARCHITECTURE.md §3 (skema) & §5 (security) -- ditambahkan setelah
-- konfirmasi owner bahwa fitur ini masuk scope sekarang (sebelumnya
-- "Manajemen stok" ada di PRD.md §5 Out of Scope untuk MVP awal).
--
-- Keputusan (dikonfirmasi owner di chat):
-- 1. Stok OTOMATIS berkurang saat checkout (kasir & online), bukan cuma
--    manual diset kasir/admin -- lihat fungsi decrement_product_stock di
--    bawah, dipanggil dari Edge Function kasir-checkout & public-checkout.
-- 2. Kalau stok 0: produk TETAP tampil di homepage publik (bukan hilang),
--    cuma dikasih label "Stok Habis" dan tidak bisa ditambah ke keranjang.
-- 3. Realtime pakai Supabase Realtime "Postgres Changes" (bukan Broadcast
--    manual di store-main-channel) -- dengar langsung perubahan tabel
--    products, supaya homepage publik auto-update begitu kasir ubah stok.
-- ============================================================================

alter table public.products
  add column if not exists stock integer not null default 0 check (stock >= 0);

comment on column public.products.stock is
  'Jumlah stok produk. Otomatis berkurang saat checkout (kasir & online) lewat fungsi decrement_product_stock(). Diedit manual oleh kasir/admin lewat RPC update_product_stock().';

-- ----------------------------------------------------------------------------
-- RPC: update_product_stock -- dipakai kasir/admin untuk SET angka stok
-- secara manual dari /kasir (dashboard) atau /admin. Sengaja RPC (bukan
-- nambah RLS UPDATE penuh ke role kasir di tabel products) supaya kasir
-- HANYA bisa ubah kolom stock, tidak bisa ubah harga/nama/kategori produk
-- (yang tetap admin-only sesuai products_update_admin, ARCHITECTURE.md §5.1).
-- ----------------------------------------------------------------------------
create or replace function public.update_product_stock(p_product_id uuid, p_stock integer)
returns public.products
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_user_role();
  v_row public.products;
begin
  if v_role not in ('admin', 'kasir') then
    raise exception 'Hanya kasir/admin yang boleh mengubah stok produk';
  end if;

  if p_stock is null or p_stock < 0 then
    raise exception 'Stok tidak boleh negatif';
  end if;

  update public.products
    set stock = p_stock
    where id = p_product_id
    returning * into v_row;

  if v_row.id is null then
    raise exception 'Produk tidak ditemukan';
  end if;

  return v_row;
end;
$$;

revoke all on function public.update_product_stock(uuid, integer) from public;
grant execute on function public.update_product_stock(uuid, integer) to authenticated;

-- ----------------------------------------------------------------------------
-- RPC: decrement_product_stock -- dipanggil server-side (service role) dari
-- Edge Function kasir-checkout & public-checkout, SETELAH item transaksi
-- final ditentukan tapi SEBELUM order dibuat. Satu panggilan = satu
-- transaksi Postgres (default plpgsql), jadi kalau salah SATU item stoknya
-- kurang, SEMUA pengurangan di panggilan ini otomatis di-rollback --
-- mencegah kondisi stok "kepotong sebagian" saat checkout gagal di tengah.
-- items: jsonb array [{ "product_id": "...", "qty": 2 }, ...]
-- ----------------------------------------------------------------------------
create or replace function public.decrement_product_stock(items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  it jsonb;
  v_product_id uuid;
  v_qty integer;
  v_updated integer;
begin
  for it in select * from jsonb_array_elements(items) loop
    v_product_id := (it->>'product_id')::uuid;
    v_qty := (it->>'qty')::integer;

    if v_qty is null or v_qty <= 0 then
      raise exception 'Qty tidak valid untuk produk %', v_product_id;
    end if;

    update public.products
      set stock = stock - v_qty
      where id = v_product_id
        and stock >= v_qty;

    get diagnostics v_updated = row_count;

    if v_updated = 0 then
      raise exception 'STOK_TIDAK_CUKUP: produk % stoknya tidak mencukupi', v_product_id;
    end if;
  end loop;
end;
$$;

-- Sengaja HANYA service_role yang boleh eksekusi -- dipanggil dari Edge
-- Function pakai service role key, bukan dari client kasir/publik langsung
-- (kalau anon/authenticated bisa panggil ini bebas, mereka bisa kurangi
-- stok produk manapun tanpa pernah benar-benar checkout).
revoke all on function public.decrement_product_stock(jsonb) from public;
grant execute on function public.decrement_product_stock(jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- RPC: restore_product_stock -- kebalikan dari decrement_product_stock,
-- dipakai kasir-checkout/public-checkout saat stok SUDAH terlanjur dipotong
-- tapi order gagal dibuat sesudahnya (mis. insert orders/order_items error)
-- -- supaya stok yang "kepotong percuma" itu dikembalikan (best-effort).
-- Sama seperti decrement_product_stock: satu panggilan = satu transaksi.
-- ----------------------------------------------------------------------------
create or replace function public.restore_product_stock(items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  it jsonb;
begin
  for it in select * from jsonb_array_elements(items) loop
    update public.products
      set stock = stock + (it->>'qty')::integer
      where id = (it->>'product_id')::uuid;
  end loop;
end;
$$;

revoke all on function public.restore_product_stock(jsonb) from public;
grant execute on function public.restore_product_stock(jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- Realtime "Postgres Changes": tambahkan products ke publication supaya
-- perubahan (termasuk UPDATE stock) bisa didengar langsung oleh subscriber
-- (Home.jsx publik & KasirDashboard). RLS "products_select_active" (Modul 2)
-- tetap berlaku -- anon cuma dapat event untuk produk yang aktif=true.
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'products'
  ) then
    alter publication supabase_realtime add table public.products;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Checklist testing manual (SKILL.md §2) -- jalankan sebelum tandai Modul 17
-- "Selesai" di TODO.md:
-- [ ] Kasir set stok produk X = 5 di /kasir -> muncul di homepage publik
--     dalam <1 detik tanpa reload.
-- [ ] Checkout kasir (cash) 2 pcs produk X -> stok di DB jadi 3, homepage
--     ikut update tanpa reload.
-- [ ] Checkout online (Midtrans) sukses -> stok ikut berkurang sesuai qty.
-- [ ] Stok produk = 0 -> homepage tetap tampilkan produk + label "Stok
--     Habis", tombol tambah ke keranjang disabled.
-- [ ] Checkout kasir dengan qty > stok tersisa -> ditolak, pesan jelas
--     "Stok tidak mencukupi", TIDAK ada order/order_items yang tersimpan.
-- [ ] Coba panggil decrement_product_stock langsung sebagai anon/authenticated
--     (bukan service_role) -> harus gagal "permission denied" (keamanan §5.1).
-- ----------------------------------------------------------------------------
