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
