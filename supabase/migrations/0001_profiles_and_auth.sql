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
