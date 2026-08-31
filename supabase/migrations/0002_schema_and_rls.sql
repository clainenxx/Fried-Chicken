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
