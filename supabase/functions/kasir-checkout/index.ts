// Edge Function: kasir-checkout
// Dipanggil dari /kasir saat klik "Bayar". Menyimpan order + order_items,
// lalu untuk metode QRIS memanggil Midtrans Core API untuk generate kode QR.
//
// PENTING (AGENTS.md §4 & ARCHITECTURE.md §5.2-§5.3): total & diskon TIDAK
// pernah dipercaya dari frontend. Harga produk diambil ulang dari DB, dan
// voucher divalidasi ulang lewat RPC `validate_voucher` (kalau sudah ada —
// Modul 8). Kalau RPC belum ada, checkout tetap jalan TANPA diskon, bukan
// gagal total, supaya Modul 5-7 tetap bisa dites sebelum Modul 8 selesai.
//
// Env var yang dibutuhkan (Supabase Dashboard -> Edge Functions -> Secrets):
// - SUPABASE_URL / SUPABASE_ANON_KEY   (otomatis tersedia)
// - SUPABASE_SERVICE_ROLE_KEY          (WAJIB, untuk insert order & baca harga produk)
// - MIDTRANS_SERVER_KEY                (WAJIB untuk metode QRIS, dari dashboard Midtrans sandbox/production)
// - MIDTRANS_IS_PRODUCTION             ("true"/"false", default "false" = sandbox)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { CORS_HEADERS, handleCorsPreflight } from '../_shared/cors.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const MIDTRANS_SERVER_KEY = Deno.env.get('MIDTRANS_SERVER_KEY') ?? ''
const MIDTRANS_IS_PRODUCTION = Deno.env.get('MIDTRANS_IS_PRODUCTION') === 'true'

const MIDTRANS_CHARGE_URL = MIDTRANS_IS_PRODUCTION
  ? 'https://api.midtrans.com/v2/charge'
  : 'https://api.sandbox.midtrans.com/v2/charge'

// QRIS di /display cuma berlaku 15 menit sebelum kasir harus ulang transaksi
// (permintaan owner). Diset eksplisit lewat `custom_expiry` Midtrans (bukan
// mengandalkan default Midtrans yang bisa berubah tanpa kita sadari) supaya
// waktu kadaluarsa di sisi Midtrans SELALU sinkron dengan yang ditampilkan
// di /display & /kasir.
const QRIS_EXPIRY_MINUTES = 15

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  })
}

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req)
  if (preflight) return preflight

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return json({ error: 'Unauthorized' }, 401)

    // Verifikasi identitas & role pemanggil dulu (harus kasir/admin) sebelum
    // apapun disimpan ke DB — sama pola dengan Edge Function manage-staff.
    const callerClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: { user }, error: userErr } = await callerClient.auth.getUser()
    if (userErr || !user) return json({ error: 'Unauthorized' }, 401)

    const { data: callerProfile } = await callerClient
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (!callerProfile || !['admin', 'kasir'].includes(callerProfile.role)) {
      return json({ error: 'Hanya kasir/admin yang boleh membuat transaksi' }, 403)
    }

    const body = await req.json()
    const { items, metode, voucher_code } = body as {
      items: { product_id: string; rasa: string; qty: number }[]
      metode: 'cash' | 'qris'
      voucher_code?: string
    }

    if (!Array.isArray(items) || items.length === 0) {
      return json({ error: 'Keranjang kosong' }, 400)
    }
    if (!['cash', 'qris'].includes(metode)) {
      return json({ error: 'Metode pembayaran tidak valid' }, 400)
    }

    // Service role dipakai HANYA setelah verifikasi role di atas lolos —
    // dibutuhkan supaya bisa insert ke orders/order_items terlepas dari RLS
    // detail per-kolom, dan supaya bisa baca harga produk apa adanya.
    const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

    // Ambil harga PRODUK LANGSUNG DARI DB — item.harga_satuan dari frontend
    // diabaikan sepenuhnya, supaya kasir (atau siapapun yang intercept
    // request) tidak bisa memanipulasi harga saat checkout.
    const productIds = [...new Set(items.map((it) => it.product_id))]
    const { data: products, error: productsErr } = await adminClient
      .from('products')
      .select('id, nama, harga, flavors, aktif')
      .in('id', productIds)

    if (productsErr) return json({ error: productsErr.message }, 500)

    const productMap = new Map((products || []).map((p) => [p.id, p]))
    const orderItemsPayload = []
    let subtotal = 0

    for (const it of items) {
      const product = productMap.get(it.product_id)
      if (!product || !product.aktif) {
        return json({ error: `Produk tidak ditemukan/nonaktif: ${it.product_id}` }, 400)
      }
      const qty = Number(it.qty)
      if (!Number.isInteger(qty) || qty <= 0) {
        return json({ error: 'Qty item tidak valid' }, 400)
      }
      const harga_satuan = Number(product.harga)
      const itemSubtotal = harga_satuan * qty
      subtotal += itemSubtotal
      orderItemsPayload.push({
        product_id: product.id,
        nama_produk: product.nama,
        rasa: it.rasa || null,
        qty,
        harga_satuan,
        subtotal: itemSubtotal,
      })
    }

    // Voucher divalidasi ulang di server. Kalau RPC Modul 8 belum ada,
    // checkout tetap lanjut tanpa diskon (bukan error 500) — lihat catatan
    // di kepala file.
    let diskon = 0
    let voucherId: string | null = null
    if (voucher_code) {
      const { data: voucherResult, error: voucherErr } = await adminClient.rpc('validate_voucher', {
        p_code: voucher_code,
        p_subtotal: subtotal,
      })
      if (!voucherErr && voucherResult?.valid) {
        diskon = Math.round((subtotal * Number(voucherResult.persen_diskon)) / 100)
        voucherId = voucherResult.id
      }
    }

    const total = Math.max(0, subtotal - diskon)

    // Modul 17 (stok produk, permintaan owner): kurangi stok SEBELUM order
    // dibuat, lewat RPC decrement_product_stock (SECURITY DEFINER, hanya
    // bisa dipanggil service_role -- lihat migration 0005_product_stock.sql).
    // Satu panggilan RPC = satu transaksi Postgres, jadi kalau ada SATU item
    // saja yang stoknya tidak cukup, SEMUA pengurangan di panggilan ini
    // otomatis rollback -- order tidak jadi dibuat sama sekali, bukan
    // "kepotong sebagian".
    const stockItems = orderItemsPayload.map((it) => ({ product_id: it.product_id, qty: it.qty }))
    const { error: stockErr } = await adminClient.rpc('decrement_product_stock', { items: stockItems })
    if (stockErr) {
      if (stockErr.message?.includes('STOK_TIDAK_CUKUP')) {
        return json({ error: 'Stok salah satu produk tidak mencukupi. Cek ulang keranjang.' }, 409)
      }
      return json({ error: stockErr.message }, 500)
    }

    const { data: order, error: orderErr } = await adminClient
      .from('orders')
      .insert({
        tipe: 'walkin',
        status: metode === 'cash' ? 'paid' : 'pending',
        subtotal,
        diskon,
        total,
        voucher_id: voucherId,
        kasir_id: user.id,
      })
      .select('id, order_token, status, subtotal, diskon, total')
      .single()

    if (orderErr) {
      // Stok sudah kepotong tapi order gagal dibuat -- kembalikan
      // (best-effort) supaya tidak "hilang" percuma.
      await adminClient.rpc('restore_product_stock', { items: stockItems }).catch(() => {})
      return json({ error: orderErr.message }, 500)
    }

    const { error: itemsErr } = await adminClient
      .from('order_items')
      .insert(orderItemsPayload.map((it) => ({ ...it, order_id: order.id })))

    if (itemsErr) {
      await adminClient.rpc('restore_product_stock', { items: stockItems }).catch(() => {})
      return json({ error: itemsErr.message }, 500)
    }

    // Cash: kasir sudah terima uang tunai secara fisik, jadi status langsung
    // 'paid' tanpa perlu verifikasi pihak ketiga (beda dengan QRIS).
    if (metode === 'cash') {
      return json({ success: true, order, metode: 'cash' })
    }

    // QRIS: generate transaksi Midtrans Core API. Kalau server key belum
    // diset (belum sempat setup sandbox), kembalikan error jelas daripada
    // request menggantung/gagal misterius.
    if (!MIDTRANS_SERVER_KEY) {
      return json({ error: 'MIDTRANS_SERVER_KEY belum diset di Edge Function secrets' }, 500)
    }

    const midtransRes = await fetch(MIDTRANS_CHARGE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Basic ' + btoa(MIDTRANS_SERVER_KEY + ':'),
      },
      body: JSON.stringify({
        payment_type: 'qris',
        transaction_details: {
          order_id: order.id,
          gross_amount: total,
        },
        // Batasi masa aktif QRIS ke 15 menit -- lewat itu, Midtrans akan
        // otomatis kirim webhook `transaction_status: 'expire'`, yang oleh
        // midtrans-webhook sudah ditangani jadi `orders.status = 'cancelled'`.
        custom_expiry: {
          expiry_duration: QRIS_EXPIRY_MINUTES,
          unit: 'minute',
        },
      }),
    })

    const midtransData = await midtransRes.json()

    if (!midtransRes.ok) {
      return json({ error: midtransData?.status_message || 'Gagal membuat transaksi Midtrans' }, 502)
    }

    const qrAction = (midtransData.actions || []).find((a: { name: string }) =>
      a.name === 'generate-qr-code'
    )

    await adminClient.from('payment_transactions').insert({
      order_id: order.id,
      midtrans_transaction_id: midtransData.transaction_id,
      status: midtransData.transaction_status,
      raw_payload: midtransData,
    })

    // expires_at dihitung sendiri di sini (bukan parsing `midtransData.expiry_time`
    // yang formatnya string lokal tanpa offset jelas) supaya konsisten dipakai
    // sebagai epoch ms oleh countdown di PaymentModal.jsx & Display.jsx --
    // durasinya sama persis (15 menit) dengan `custom_expiry` di atas.
    const expiresAt = Date.now() + QRIS_EXPIRY_MINUTES * 60 * 1000

    return json({
      success: true,
      order,
      metode: 'qris',
      qr_url: qrAction?.url ?? null,
      expires_at: expiresAt,
    })
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})
