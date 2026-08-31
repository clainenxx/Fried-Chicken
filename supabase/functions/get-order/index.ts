// Edge Function: get-order
// Dipanggil dari /order/:order_token (halaman QR pickup customer, TANPA
// login). Karena tabel `orders` sengaja TIDAK punya policy SELECT untuk
// anon (ARCHITECTURE.md §5.1 — order_token adalah UUID acak, bukan boleh
// di-enumerate lewat query publik), lookup satu order dilakukan lewat sini
// pakai service role, HANYA berdasarkan order_token exact match yang
// dikirim caller (bukan list/browse semua order).
//
// Env var: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (Edge Function secrets).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { CORS_HEADERS, handleCorsPreflight } from '../_shared/cors.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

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
    const url = new URL(req.url)
    const orderToken = url.searchParams.get('order_token') ?? (await req.clone().json().catch(() => null))?.order_token

    if (!orderToken) return json({ error: 'order_token wajib diisi' }, 400)

    const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

    // Hanya kolom yang aman ditampilkan ke publik lewat QR — tidak
    // mengembalikan seluruh baris (mis. kasir_id tidak relevan buat customer).
    const { data: order, error } = await adminClient
      .from('orders')
      .select('id, order_token, status, nama_customer, subtotal, diskon, total, sudah_diambil, created_at')
      .eq('order_token', orderToken)
      .single()

    if (error || !order) return json({ error: 'Order tidak ditemukan' }, 404)

    const { data: items } = await adminClient
      .from('order_items')
      .select('nama_produk, rasa, qty, harga_satuan, subtotal')
      .eq('order_id', order.id)

    return json({ order, items: items ?? [] })
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})
