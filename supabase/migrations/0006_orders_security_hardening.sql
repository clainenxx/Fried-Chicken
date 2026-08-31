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
