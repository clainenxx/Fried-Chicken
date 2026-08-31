-- ============================================================================
-- AyamKu — Consolidated Supabase Schema
-- ============================================================================
-- File ini adalah GABUNGAN dari seluruh supabase/migrations/*.sql (0001-0007)
-- secara berurutan, dipakai untuk SETUP CEPAT project Supabase BARU dari nol
-- (misalnya setelah clone repo ini dari GitHub) — jalankan sekali lewat
-- Supabase Dashboard -> SQL Editor -> New Query -> tempel seluruh isi file
-- ini -> Run. Hasil akhirnya identik dengan menjalankan
-- `supabase db push` di project asli (file ini memang cuma hasil concat
-- migration satu-satu, urutannya dipertahankan persis, tidak ada yang
-- ditulis ulang manual) — jadi 100% sinkron dengan riwayat migration di
-- folder migrations/.
--
-- PENTING:
-- - Hanya untuk project Supabase yang MASIH KOSONG (baru dibuat). Kalau
--   project Anda sudah pernah dipakai/ada datanya, JANGAN jalankan file
--   ini — pakai `supabase db push` dari folder migrations/ saja supaya
--   Supabase CLI yang urus mana migration yang sudah/belum jalan.
-- - File ini HANYA schema database (tabel, RLS policy, function/RPC,
--   trigger, index, Realtime publication). TIDAK termasuk Edge Functions
--   (supabase/functions/*) — itu di-deploy terpisah lewat Supabase CLI,
--   lihat README.md bagian "Setup dari Nol" untuk urutan lengkapnya.
-- - Kalau Anda pegang Supabase CLI, cara yang lebih direkomendasikan
--   (bukan file ini) adalah `supabase link` lalu `supabase db push` —
--   itu menjalankan file-file di migrations/ satu-satu dengan tracking
--   versi yang rapi. File schema.sql ini adalah ALTERNATIF untuk yang
--   tidak mau install Supabase CLI dan cukup pakai SQL Editor di browser.
--
-- Sumber (urutan eksekusi PERSIS seperti ini):
--   1. migrations/0001_profiles_and_auth.sql          — Modul 1: Auth & Role
--   2. migrations/0002_schema_and_rls.sql              — Modul 2: Skema inti + RLS
--   3. migrations/0003_voucher_rpc.sql                 — Modul 8: RPC validate_voucher
--   4. migrations/0004_voucher_code_lookup_rpc.sql      — Modul 8: RPC lookup kode voucher
--   5. migrations/0005_product_stock.sql                — Modul 17: Stok produk + Realtime
--   6. migrations/0006_orders_security_hardening.sql     — Modul 18: Kunci mutasi orders + fix stok
--   7. migrations/0007_drop_unused_orders_policies.sql   — Modul 18: Cabut policy tak terpakai
--
-- Kalau nanti ada migration baru (0008 dst.), file ini WAJIB di-generate
-- ulang (concat migration terbaru) supaya tidak basi — lihat AGENTS.md
-- soal kewajiban sinkronisasi dokumentasi/skema.
-- ============================================================================

-- ============================================================================
-- SUMBER: migrations/0001_profiles_and_auth.sql
-- ============================================================================
-- ============================================================================
-- Modul 1: Auth & Role (Kasir/Admin)
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  role text not null check (role in ('admin', 'kasir')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Helper function: ambil role user yang sedang login.
-- SECURITY DEFINER supaya query ini tidak kena RLS dirinya sendiri
-- (mencegah infinite recursion saat dipakai di dalam policy profiles).
create or replace function public.current_user_role()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- User boleh lihat profil miliknya sendiri (untuk tahu role-nya sendiri di frontend)
create policy "profiles_select_own"
  on public.profiles for select
  using (id = auth.uid());

-- Admin boleh lihat semua profil (untuk halaman /admin/kasir)
create policy "profiles_select_admin"
  on public.profiles for select
  using (public.current_user_role() = 'admin');

-- Admin boleh update profil siapa saja (contoh: ganti role)
create policy "profiles_update_admin"
  on public.profiles for update
  using (public.current_user_role() = 'admin');

-- Sengaja TIDAK ada policy INSERT/DELETE untuk role anon/authenticated.
-- Pembuatan & penghapusan akun staff HANYA lewat Edge Function `manage-staff`
-- yang pakai service role key (lihat supabase/functions/manage-staff),
-- supaya selalu ada validasi "hanya admin yang boleh menambah staff baru".

-- ============================================================================
-- BOOTSTRAP: cara buat admin PERTAMA (chicken-and-egg problem)
-- Edge Function `manage-staff` mensyaratkan ada admin yang login untuk bisa
-- menambah staff lain. Untuk admin pertama, harus dibuat manual:
--
-- 1. Buka Supabase Dashboard -> Authentication -> Add user -> isi email &
--    password, centang "Auto Confirm User".
-- 2. Copy UUID user yang baru dibuat dari tabel auth.users.
-- 3. Jalankan SQL berikut di SQL Editor (ganti value sesuai):
--
--    insert into public.profiles (id, full_name, email, role)
--    values ('<uuid-dari-langkah-2>', 'Nama Admin', 'admin@ayamku.com', 'admin');
--
-- Setelah itu, admin ini bisa login ke /admin/login dan menambah kasir/admin
-- lain lewat halaman /admin/kasir secara normal.
-- ============================================================================

-- ============================================================================
-- SUMBER: migrations/0002_schema_and_rls.sql
-- ============================================================================
-- ============================================================================
-- Modul 2: Skema Database & RLS
-- Ref: ARCHITECTURE.md §3 (skema) & §5 (security checklist)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Helper: trigger generic buat auto-update kolom updated_at
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- TABEL: products
-- ============================================================================
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  deskripsi text,
  harga numeric(12,2) not null check (harga >= 0),
  kategori text not null,
  -- opsi rasa per produk, default Pedas/Original sesuai PRD §4.1.
  -- Pakai jsonb array supaya fleksibel kalau nanti ada rasa lain per produk.
  flavors jsonb not null default '["Original", "Pedas"]'::jsonb,
  gambar_url text,
  aktif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

create index if not exists idx_products_aktif on public.products (aktif);

alter table public.products enable row level security;

-- Publik (anon + authenticated) hanya boleh lihat produk yang aktif
create policy "products_select_active"
  on public.products for select
  using (aktif = true);

-- Admin boleh lihat semua produk (termasuk nonaktif) untuk halaman /admin/produk
create policy "products_select_admin"
  on public.products for select
  using (public.current_user_role() = 'admin');

-- Hanya admin yang boleh insert/update/delete produk
create policy "products_insert_admin"
  on public.products for insert
  with check (public.current_user_role() = 'admin');

create policy "products_update_admin"
  on public.products for update
  using (public.current_user_role() = 'admin');

create policy "products_delete_admin"
  on public.products for delete
  using (public.current_user_role() = 'admin');

-- ============================================================================
-- TABEL: banners
-- ============================================================================
create table if not exists public.banners (
  id uuid primary key default gen_random_uuid(),
  gambar_url text not null,
  judul text,
  link text,
  urutan int not null default 0,
  aktif boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_banners_aktif_urutan on public.banners (aktif, urutan);

alter table public.banners enable row level security;

create policy "banners_select_active"
  on public.banners for select
  using (aktif = true);

create policy "banners_select_admin"
  on public.banners for select
  using (public.current_user_role() = 'admin');

create policy "banners_insert_admin"
  on public.banners for insert
  with check (public.current_user_role() = 'admin');

create policy "banners_update_admin"
  on public.banners for update
  using (public.current_user_role() = 'admin');

create policy "banners_delete_admin"
  on public.banners for delete
  using (public.current_user_role() = 'admin');

-- ============================================================================
-- TABEL: vouchers
-- Catatan keamanan (ARCHITECTURE §5.1): publik TIDAK boleh SELECT langsung ke
-- tabel ini (supaya kode voucher tidak bisa di-enumerasi). Validasi voucher
-- untuk publik/kasir wajib lewat RPC SECURITY DEFINER (dibuat di Modul 8).
-- ============================================================================
create table if not exists public.vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  persen_diskon numeric(5,2) not null check (persen_diskon > 0 and persen_diskon <= 100),
  aktif boolean not null default true,
  tanggal_expired timestamptz,
  min_belanja numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

alter table public.vouchers enable row level security;

-- Sengaja TIDAK ada policy SELECT untuk anon/kasir biasa.
-- Kasir & customer online validasi voucher lewat RPC (Modul 8), bukan query langsung.

create policy "vouchers_select_admin"
  on public.vouchers for select
  using (public.current_user_role() = 'admin');

create policy "vouchers_insert_admin"
  on public.vouchers for insert
  with check (public.current_user_role() = 'admin');

create policy "vouchers_update_admin"
  on public.vouchers for update
  using (public.current_user_role() = 'admin');

create policy "vouchers_delete_admin"
  on public.vouchers for delete
  using (public.current_user_role() = 'admin');

-- ============================================================================
-- TABEL: settings (key-value sederhana, mis. notification_email)
-- ============================================================================
create table if not exists public.settings (
  key text primary key,
  value text,
  updated_at timestamptz not null default now()
);

create trigger trg_settings_updated_at
  before update on public.settings
  for each row execute function public.set_updated_at();

alter table public.settings enable row level security;

-- Hanya admin yang boleh baca/tulis settings dari client.
-- Edge Function (service role) selalu bisa baca ini untuk kirim notifikasi email,
-- karena service role bypass RLS.
create policy "settings_all_admin"
  on public.settings for all
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- ============================================================================
-- TABEL: orders
-- ============================================================================
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  -- dipakai di URL /order/:order_token — UUID random, bukan ID sekuensial (ARCHITECTURE §5.4)
  order_token uuid not null default gen_random_uuid(),
  tipe text not null check (tipe in ('walkin', 'online')),
  status text not null default 'pending' check (status in ('pending', 'paid', 'completed', 'cancelled')),
  nama_customer text,
  no_telp text,
  email text,
  subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
  diskon numeric(12,2) not null default 0 check (diskon >= 0),
  total numeric(12,2) not null default 0 check (total >= 0),
  voucher_id uuid references public.vouchers (id),
  -- flag anti double-redeem saat scan QR pickup (Modul 12)
  sudah_diambil boolean not null default false,
  -- kasir yang memproses transaksi walk-in (nullable untuk order online)
  kasir_id uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_token)
);

create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

create index if not exists idx_orders_status on public.orders (status);
create index if not exists idx_orders_created_at on public.orders (created_at desc);
create index if not exists idx_orders_order_token on public.orders (order_token);

alter table public.orders enable row level security;

-- Sengaja TIDAK ada policy INSERT untuk anon (ARCHITECTURE §5.1): order online
-- dibuat lewat Edge Function pakai service role, bukan langsung insert ke tabel
-- dari browser customer.

-- Kasir & admin boleh lihat semua order (dibutuhkan utk dashboard kasir & laporan)
create policy "orders_select_staff"
  on public.orders for select
  using (public.current_user_role() in ('admin', 'kasir'));

-- Kasir & admin boleh insert order (dipakai utk transaksi walk-in dari /kasir)
create policy "orders_insert_staff"
  on public.orders for insert
  with check (public.current_user_role() in ('admin', 'kasir'));

-- Kasir & admin boleh update order (mis. tandai lunas cash, tandai completed saat scan QR)
create policy "orders_update_staff"
  on public.orders for update
  using (public.current_user_role() in ('admin', 'kasir'));

-- Tidak ada policy DELETE sama sekali — riwayat transaksi tidak boleh dihapus dari client.

-- ============================================================================
-- TABEL: order_items
-- ============================================================================
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  -- snapshot nama produk saat transaksi, supaya riwayat tidak berubah kalau produk diedit/dihapus nanti
  nama_produk text not null,
  rasa text,
  qty int not null check (qty > 0),
  harga_satuan numeric(12,2) not null check (harga_satuan >= 0),
  subtotal numeric(12,2) not null check (subtotal >= 0)
);

create index if not exists idx_order_items_order_id on public.order_items (order_id);

alter table public.order_items enable row level security;

create policy "order_items_select_staff"
  on public.order_items for select
  using (public.current_user_role() in ('admin', 'kasir'));

create policy "order_items_insert_staff"
  on public.order_items for insert
  with check (public.current_user_role() in ('admin', 'kasir'));

create policy "order_items_update_staff"
  on public.order_items for update
  using (public.current_user_role() in ('admin', 'kasir'));

-- ============================================================================
-- TABEL: payment_transactions
-- Catatan: hanya diisi/diupdate dari Edge Function webhook Midtrans (service
-- role, bypass RLS). Dari client, staff hanya boleh SELECT untuk keperluan audit.
-- ============================================================================
create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  midtrans_transaction_id text,
  status text,
  raw_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_payment_transactions_updated_at
  before update on public.payment_transactions
  for each row execute function public.set_updated_at();

create index if not exists idx_payment_transactions_order_id on public.payment_transactions (order_id);

alter table public.payment_transactions enable row level security;

create policy "payment_transactions_select_staff"
  on public.payment_transactions for select
  using (public.current_user_role() in ('admin', 'kasir'));

-- Sengaja tidak ada policy insert/update/delete untuk client sama sekali —
-- tabel ini murni ditulis oleh webhook Edge Function via service role key.

-- ============================================================================
-- Catatan uji manual DoD Modul 2 (ARCHITECTURE §6):
-- 1. Pakai anon key, coba: select * from vouchers; -> harus gagal/kosong (RLS blok).
-- 2. Pakai anon key, coba: select * from products; -> hanya baris aktif=true yang muncul.
-- 3. Pakai anon key, coba: insert into orders (...) values (...); -> harus gagal (no policy).
-- 4. Login sebagai kasir, insert ke orders & order_items -> harus berhasil.
-- 5. Login sebagai kasir, coba insert/update ke products atau vouchers -> harus gagal.
-- 6. Login sebagai admin, CRUD ke products/banners/vouchers/settings -> harus berhasil semua.
-- ============================================================================

-- ============================================================================
-- SUMBER: migrations/0003_voucher_rpc.sql
-- ============================================================================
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

-- ============================================================================
-- SUMBER: migrations/0004_voucher_code_lookup_rpc.sql
-- ============================================================================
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

-- ============================================================================
-- SUMBER: migrations/0005_product_stock.sql
-- ============================================================================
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

-- ============================================================================
-- SUMBER: migrations/0006_orders_security_hardening.sql
-- ============================================================================
-- ============================================================================
-- Modul 18: Security Hardening -- Batasi mutasi tabel `orders`
-- Ref: security review yang diminta owner (2026-08-30), 2 temuan risiko
-- tinggi:
--
-- 1. RLS "orders_update_staff" (Modul 2) mengizinkan UPDATE kolom APAPUN di
--    baris orders manapun oleh siapapun berrole admin/kasir -- row-level
--    security tidak membatasi KOLOM. Praktiknya, hanya 2 mutasi client-side
--    yang legit (verifyPickup & cancelPendingPayment), tapi lewat policy
--    lama, kasir/admin manapun SECARA TEKNIS bisa panggil
--    `supabase.from('orders').update({status:'paid', total:0})` langsung
--    dari console browser, melewati semua validasi harga server-side yang
--    sudah ada di kasir-checkout/public-checkout/midtrans-webhook.
--    Fix: pindahkan 2 mutasi itu ke RPC SECURITY DEFINER yang cuma
--    mengizinkan transisi status SPESIFIK dengan guard atomic yang sama
--    persis dengan logic lama (bukan longgar), lalu CABUT policy UPDATE
--    umum -- tabel orders jadi update-deny-all untuk client langsung,
--    RPC (jalan sebagai owner function, bukan lewat RLS) yang jadi
--    satu-satunya jalan resmi.
--
-- 2. Bug (ditemukan bareng review ini, bagian dari Modul 17): stok yang
--    sudah dipotong saat order dibuat TIDAK dikembalikan kalau order
--    berakhir batal/kadaluarsa (webhook Midtrans deny/cancel/expire, atau
--    tombol "Batalkan Pembayaran" kasir). Endpoint public-checkout itu
--    ANON (tanpa login) dan memotong stok sejak order dibuat (bukan baru
--    saat 'paid') -- tanpa fix ini, siapapun bisa checkout berulang kali
--    tanpa pernah bayar untuk menghabiskan stok produk (DoS stok).
--    Fix: RPC cancel_pending_order() memanggil restore_product_stock()
--    (Modul 17) sebelum return, dan midtrans-webhook (Edge Function) juga
--    di-update untuk restore stok di jalur deny/cancel/expire -- KEDUANYA
--    pakai guard `.eq('status','pending')` sebelum update supaya restore
--    stok idempotent (Midtrans lazim kirim webhook notification duplikat --
--    tanpa guard ini, webhook yang sama bisa restore stok berkali-kali).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- RPC: cancel_pending_order -- ganti akses UPDATE langsung dari
-- checkoutApi.js: cancelPendingPayment(). Guard atomic PERSIS sama dengan
-- kode lama (`status='pending'` sebelum diubah ke 'cancelled') supaya
-- perilaku existing (mis. race dengan webhook payment_success) tidak
-- berubah -- hanya jalurnya yang dipindah dari RLS ke RPC + tambah restore
-- stok.
-- ----------------------------------------------------------------------------
create or replace function public.cancel_pending_order(p_order_id uuid)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_user_role();
  v_order public.orders;
begin
  if v_role not in ('admin', 'kasir') then
    raise exception 'Hanya kasir/admin yang boleh membatalkan transaksi';
  end if;

  update public.orders
    set status = 'cancelled'
    where id = p_order_id and status = 'pending'
    returning * into v_order;

  if v_order.id is null then
    raise exception 'ORDER_TIDAK_BISA_DIBATALKAN: order sudah berubah status atau tidak ditemukan';
  end if;

  perform public.restore_product_stock(
    (select coalesce(jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty)), '[]'::jsonb)
     from public.order_items
     where order_id = p_order_id and product_id is not null)
  );

  return v_order;
end;
$$;

revoke all on function public.cancel_pending_order(uuid) from public;
grant execute on function public.cancel_pending_order(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- RPC: verify_order_pickup -- ganti akses SELECT+UPDATE langsung dari
-- ordersApi.js: verifyPickup(). Logic persis sama (semua reason/message
-- dipertahankan 1:1 supaya UI ScanQrModal.jsx tidak perlu diubah), cuma
-- dieksekusi server-side sebagai RPC. Guard atomic
-- `status='paid' and sudah_diambil=false` dipertahankan sama persis untuk
-- mencegah double-redeem race condition (ARCHITECTURE.md §5.11).
-- ----------------------------------------------------------------------------
create or replace function public.verify_order_pickup(p_order_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_user_role();
  v_order public.orders;
  v_updated public.orders;
  v_token uuid;
begin
  if v_role not in ('admin', 'kasir') then
    raise exception 'Hanya kasir/admin yang boleh scan QR pickup';
  end if;

  begin
    v_token := p_order_token::uuid;
  exception when others then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'message', 'Order tidak ditemukan. Pastikan QR yang di-scan benar.');
  end;

  select * into v_order from public.orders where order_token = v_token;

  if v_order.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'message', 'Order tidak ditemukan. Pastikan QR yang di-scan benar.');
  end if;

  if v_order.tipe <> 'online' then
    return jsonb_build_object(
      'ok', false, 'reason', 'not_online', 'message', 'QR ini bukan QR pickup order online.',
      'order', to_jsonb(v_order)
    );
  end if;

  if v_order.sudah_diambil or v_order.status = 'completed' then
    return jsonb_build_object(
      'ok', false, 'reason', 'already_picked', 'message', 'Order ini sudah pernah diambil sebelumnya.',
      'order', to_jsonb(v_order)
    );
  end if;

  if v_order.status = 'pending' then
    return jsonb_build_object(
      'ok', false, 'reason', 'not_paid', 'message', 'Order ini belum dibayar, belum bisa diambil.',
      'order', to_jsonb(v_order)
    );
  end if;

  if v_order.status = 'cancelled' then
    return jsonb_build_object(
      'ok', false, 'reason', 'cancelled', 'message', 'Order ini sudah dibatalkan.',
      'order', to_jsonb(v_order)
    );
  end if;

  if now() - v_order.created_at > interval '24 hours' then
    return jsonb_build_object(
      'ok', false, 'reason', 'expired',
      'message', 'QR ini sudah lewat masa berlaku 1x24 jam dan tidak bisa diproses lagi.',
      'order', to_jsonb(v_order)
    );
  end if;

  update public.orders
    set status = 'completed', sudah_diambil = true
    where id = v_order.id and status = 'paid' and sudah_diambil = false
    returning * into v_updated;

  if v_updated.id is null then
    return jsonb_build_object(
      'ok', false, 'reason', 'already_picked',
      'message', 'Order ini baru saja diambil (kemungkinan di-scan bersamaan).',
      'order', to_jsonb(v_order)
    );
  end if;

  return jsonb_build_object('ok', true, 'order', to_jsonb(v_updated));
end;
$$;

revoke all on function public.verify_order_pickup(text) from public;
grant execute on function public.verify_order_pickup(text) to authenticated;

-- ----------------------------------------------------------------------------
-- Cabut policy UPDATE umum di orders. Setelah ini, TIDAK ADA jalan bagi
-- client (anon/authenticated, termasuk kasir/admin) untuk UPDATE baris
-- orders langsung lewat PostgREST/supabase-js -- satu-satunya jalur resmi
-- sekarang: kasir-checkout/public-checkout/midtrans-webhook (service role,
-- tidak kena RLS sama sekali) untuk status paid/cancelled, dan
-- cancel_pending_order()/verify_order_pickup() (RPC di atas, jalan sebagai
-- owner function jadi juga tidak kena RLS) untuk 2 mutasi kasir yang legit.
-- ----------------------------------------------------------------------------
drop policy if exists "orders_update_staff" on public.orders;

-- ----------------------------------------------------------------------------
-- Checklist testing manual (SKILL.md §2) -- jalankan sebelum tandai Modul 18
-- "Selesai" di TODO.md:
-- [ ] Coba `supabase.from('orders').update({status:'paid'}).eq('id', X)`
--     langsung dari console browser sebagai kasir yang login -> HARUS gagal
--     (RLS deny, tidak ada policy UPDATE lagi).
-- [ ] Kasir batalkan transaksi QRIS yang masih pending (tombol "Batalkan
--     Pembayaran") -> order jadi cancelled, DAN stok produk yang sempat
--     dipotong saat checkout kembali ke angka semula.
-- [ ] QRIS dibiarkan sampai 15 menit habis (tidak dibayar) -> webhook
--     Midtrans expire masuk -> order cancelled, stok ikut dikembalikan.
-- [ ] Kirim webhook `expire`/`cancel` yang SAMA dua kali (simulasi duplikat
--     notifikasi Midtrans, hal yang lazim terjadi) -> stok HANYA
--     dikembalikan sekali, tidak dobel (idempotency guard).
-- [ ] Scan QR pickup valid -> tetap berfungsi sama seperti sebelumnya
--     (semua kondisi: sukses, sudah diambil, belum bayar, dibatalkan,
--     expired 24 jam) -- lewat RPC verify_order_pickup, bukan lagi RLS.
-- [ ] Scan QR pickup dari 2 device nyaris bersamaan -> tetap cuma 1 yang
--     berhasil (guard atomic tidak berubah).
-- ----------------------------------------------------------------------------

-- ============================================================================
-- SUMBER: migrations/0007_drop_unused_orders_policies.sql
-- ============================================================================
-- ============================================================================
-- Modul 18 (lanjutan) -- Temuan #5: cabut policy yang tidak pernah dipakai
-- Ref: security review yang diminta owner (2026-08-30/31).
--
-- Setelah migration 0006 mencabut `orders_update_staff`, ditemukan 3 policy
-- lain di tabel orders/order_items (dari migration 0002) yang SAMA-SAMA
-- tidak dibatasi kolom DAN, setelah dicek ke seluruh src/, TIDAK PERNAH
-- dipakai satu pun oleh kode aplikasi (semua jalur legit sudah lewat
-- Edge Function service role atau RPC SECURITY DEFINER):
--   - orders_insert_staff        -- kasir-checkout/public-checkout pakai
--                                    service role, bukan insert langsung
--   - order_items_insert_staff   -- sama, item selalu diinsert bareng order
--                                    lewat Edge Function
--   - order_items_update_staff   -- tidak ada alur yang pernah update
--                                    order_items dari client sama sekali
--                                    (snapshot harga/qty/subtotal per
--                                    transaksi seharusnya immutable setelah
--                                    dibuat)
--
-- Karena tidak dipakai kode manapun, TIDAK perlu RPC pengganti (beda dengan
-- orders_update_staff kemarin yang punya 2 pemakai legit) -- cukup dicabut.
-- Tanpa fix ini, kasir/admin manapun secara teknis bisa dari console
-- browser: (a) insert order palsu berstatus 'paid' tanpa lewat
-- kasir-checkout sama sekali, atau (b) ubah harga_satuan/qty/subtotal di
-- order_items milik transaksi lama yang sudah selesai, merusak riwayat &
-- laporan penjualan.
-- ============================================================================

drop policy if exists "orders_insert_staff" on public.orders;
drop policy if exists "order_items_insert_staff" on public.order_items;
drop policy if exists "order_items_update_staff" on public.order_items;

-- Catatan: orders_select_staff, order_items_select_staff TETAP ADA (kasir
-- dashboard & laporan masih perlu baca semua order) -- yang dicabut cuma
-- insert/update yang tidak terpakai. payment_transactions sudah dari awal
-- (migration 0002) tidak punya policy insert/update untuk client, jadi
-- tidak perlu disentuh di sini.

-- ----------------------------------------------------------------------------
-- Checklist testing manual -- jalankan sebelum tandai selesai di TODO.md:
-- [ ] Sebagai kasir yang login, coba `supabase.from('orders').insert({...})`
--     langsung dari console browser -> HARUS gagal (RLS deny, tidak ada
--     policy insert lagi).
-- [ ] Sebagai kasir yang login, coba
--     `supabase.from('order_items').update({harga_satuan:1}).eq('id', X)`
--     -> HARUS gagal (RLS deny).
-- [ ] Alur normal TETAP jalan tanpa berubah sama sekali: checkout kasir
--     (cash) & checkout online (QRIS) tetap berhasil membuat order +
--     order_items (keduanya lewat service role di Edge Function, tidak
--     kena RLS ini).
-- ----------------------------------------------------------------------------

-- ============================================================================
-- SELESAI. Lanjutkan ke README.md bagian "Setup dari Nol" untuk:
-- 1. Deploy Edge Functions (supabase/functions/*)
-- 2. Set semua secrets (service role, Midtrans, R2, SMTP)
-- 3. Buat akun admin pertama (tidak ada di SQL ini -- lihat README)
-- ============================================================================
