// Edge Function: public-checkout
// Dipanggil dari /checkout (customer online, TANPA login) saat klik "Bayar".
// Beda dengan kasir-checkout (Modul 5/7): tidak ada verifikasi role kasir/
// admin di sini karena memang dipanggil anon — tapi prinsip yang sama tetap
// berlaku (AGENTS.md §4 & ARCHITECTURE.md §5.2-§5.3): harga & diskon TIDAK
// PERNAH dipercaya dari frontend, semua dihitung ulang di server dari DB.
//
// Order dibuat dengan tipe='online', status='pending', lalu Midtrans Snap
// Transaction dibuat untuk dapat snap_token (dipakai frontend buka popup
// Snap.js). Status HANYA boleh berubah jadi 'paid' lewat midtrans-webhook
// setelah verifikasi signature — bukan dari sini.
//
// Env var yang dibutuhkan (sama dengan kasir-checkout, Supabase Edge
// Function Secrets):
// - SUPABASE_URL / SUPABASE_ANON_KEY   (otomatis tersedia)
// - SUPABASE_SERVICE_ROLE_KEY          (WAJIB, insert order tanpa perlu policy anon)
// - MIDTRANS_SERVER_KEY                (WAJIB, dari dashboard Midtrans sandbox/production)
// - MIDTRANS_IS_PRODUCTION             ("true"/"false", default "false" = sandbox)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { CORS_HEADERS, handleCorsPreflight } from '../_shared/cors.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const MIDTRANS_SERVER_KEY = Deno.env.get('MIDTRANS_SERVER_KEY') ?? ''
const MIDTRANS_IS_PRODUCTION = Deno.env.get('MIDTRANS_IS_PRODUCTION') === 'true'

const MIDTRANS_SNAP_URL = MIDTRANS_IS_PRODUCTION
  ? 'https://app.midtrans.com/snap/v1/transactions'
  : 'https://app.sandbox.midtrans.com/snap/v1/transactions'

// Validasi sederhana, cukup untuk cegah data jelas-jelas sampah/XSS di kolom
// yang nanti dirender ulang (nama customer) — sesuai ARCHITECTURE.md §5.10.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
function sanitizeText(v: unknown, maxLen = 100) {
  return String(v ?? '').replace(/[<>]/g, '').trim().slice(0, maxLen)
}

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
    const body = await req.json()
    const { items, nama_customer, no_telp, email, voucher_code } = body as {
      items: { product_id: string; rasa: string; qty: number }[]
      nama_customer: string
      no_telp: string
      email: string
      voucher_code?: string
    }

    if (!Array.isArray(items) || items.length === 0) {
      return json({ error: 'Keranjang kosong' }, 400)
    }

    const namaCustomer = sanitizeText(nama_customer, 100)
    const noTelp = sanitizeText(no_telp, 20)
    const emailCustomer = sanitizeText(email, 150)
    if (!namaCustomer) return json({ error: 'Nama wajib diisi' }, 400)
    if (!noTelp) return json({ error: 'No. telp wajib diisi' }, 400)
    if (!emailCustomer || !EMAIL_RE.test(emailCustomer)) {
      return json({ error: 'Email tidak valid' }, 400)
    }

    // Service role dipakai karena memang tidak ada (dan sengaja tidak ada,
    // ARCHITECTURE.md §5.1) policy INSERT untuk anon di tabel orders —
    // order online harus lewat sini, bukan langsung dari browser.
    const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

    // Harga produk diambil ulang dari DB — sama pola dengan kasir-checkout.
    const productIds = [...new Set(items.map((it) => it.product_id))]
    const { data: products, error: productsErr } = await adminClient
      .from('products')
      .select('id, nama, harga, aktif')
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

    // Voucher divalidasi ulang server-side lewat RPC yang sama dengan kasir
    // (Modul 8) — angka diskon dari frontend diabaikan sepenuhnya.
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
    if (total <= 0) {
      return json({ error: 'Total transaksi tidak valid' }, 400)
    }

    // Modul 17 (stok produk, permintaan owner): sama seperti kasir-checkout
    // -- kurangi stok SEBELUM order dibuat lewat RPC service-role-only
    // decrement_product_stock (migration 0005_product_stock.sql). Order
    // online masih 'pending' di titik ini (menunggu Snap), tapi stok sudah
    // dianggap "dipesan" begitu customer klik bayar -- konsisten dengan
    // instruksi owner (stok berkurang saat checkout, bukan baru saat
    // webhook 'paid'). Kalau nanti ternyata banyak transaksi pending yang
    // tidak pernah dibayar sampai bikin stok "nyangkut", ini perlu
    // ditambah job pelepasan stok utk order pending kadaluarsa -- catat di
    // TODO.md sebagai follow-up, belum diimplementasi di sini.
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
        tipe: 'online',
        status: 'pending',
        nama_customer: namaCustomer,
        no_telp: noTelp,
        email: emailCustomer,
        subtotal,
        diskon,
        total,
        voucher_id: voucherId,
      })
      .select('id, order_token, status, subtotal, diskon, total')
      .single()

    if (orderErr) {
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

    if (!MIDTRANS_SERVER_KEY) {
      return json({ error: 'MIDTRANS_SERVER_KEY belum diset di Edge Function secrets' }, 500)
    }

    // Snap Transaction API — beda dari Core API QRIS yang dipakai kasir-checkout
    // (ARCHITECTURE.md §4.2 & keputusan owner: pakai Snap popup untuk online).
    // Midtrans Snap MENOLAK transaksi (400/502) kalau total item_details
    // tidak persis sama dengan gross_amount. `total` di sini sudah dikurangi
    // diskon voucher, tapi item_details di bawah cuma harga asli per item —
    // jadi kalau ada voucher, jumlahnya beda dan Snap API reject. Fix:
    // tambahkan 1 baris "diskon" bernilai negatif supaya totalnya balance.
    const itemDetails = orderItemsPayload.map((it) => ({
      id: it.product_id ?? undefined,
      name: `${it.nama_produk}${it.rasa ? ` (${it.rasa})` : ''}`.slice(0, 50),
      price: it.harga_satuan,
      quantity: it.qty,
    }))
    if (diskon > 0) {
      itemDetails.push({
        id: 'diskon-voucher',
        name: 'Diskon Voucher'.slice(0, 50),
        price: -diskon,
        quantity: 1,
      })
    }

    const midtransBody = {
      transaction_details: {
        order_id: order.id,
        gross_amount: total,
      },
      customer_details: {
        first_name: namaCustomer,
        phone: noTelp,
        email: emailCustomer,
      },
      item_details: itemDetails,
    }

    const midtransSum = itemDetails.reduce((sum, it) => sum + it.price * it.quantity, 0)
    if (midtransSum !== total) {
      // Harusnya tidak pernah kejadian (jaring pengaman) — kalau kejadian,
      // ada bug pembulatan lain, mendingan drop item_details sama sekali
      // (opsional buat Snap) daripada Snap API reject seluruh transaksi.
      delete (midtransBody as { item_details?: unknown }).item_details
    }

    const midtransRes = await fetch(MIDTRANS_SNAP_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Basic ' + btoa(MIDTRANS_SERVER_KEY + ':'),
      },
      body: JSON.stringify(midtransBody),
    })

    const snapData = await midtransRes.json()

    if (!midtransRes.ok) {
      return json({ error: snapData?.error_messages?.[0] || 'Gagal membuat transaksi Midtrans' }, 502)
    }

    return json({
      success: true,
      order,
      snap_token: snapData.token,
    })
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})
