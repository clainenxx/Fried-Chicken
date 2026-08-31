// Dipakai semua Edge Function yang dipanggil langsung dari browser
// (admin panel, /kasir). Tanpa header ini, browser memblokir response di
// tahap preflight (OPTIONS) sebelum request sungguhan sempat sampai ke sini
// — gejalanya persis "Failed to send a request to the Edge Function" +
// error CORS di console, walaupun function-nya sendiri tidak error apapun.
//
// Modul 18 (security hardening, temuan #3): sebelumnya Access-Control-
// Allow-Origin selalu '*' di SEMUA function, termasuk yang menerima
// Authorization header (kasir-checkout, manage-staff, dst.) -- kalau token
// kasir/admin bocor lewat jalur lain (XSS di situs lain, ekstensi browser
// jahat, dst.), wildcard CORS mempermudah origin manapun memakainya untuk
// memanggil endpoint sensitif ini dari browser korban. Fix: origin dibatasi
// ke ALLOWED_ORIGIN (env var, isi domain frontend production, mis.
// "https://ayamku.netlify.app") kalau sudah diset. FALLBACK ke '*' kalau
// env var belum diset (dev lokal / belum sempat dikonfigurasi) supaya
// tidak diam-diam merusak semua Edge Function yang sudah jalan -- begitu
// ALLOWED_ORIGIN diisi di Supabase Edge Function secrets, proteksi ini
// otomatis aktif tanpa perlu redeploy ulang kode.
const ALLOWED_ORIGIN = Deno.env.get('ALLOWED_ORIGIN') || '*'

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  // Perlu ada begitu Origin dibatasi (bukan '*') supaya cache/CDN di
  // depan Edge Function tidak keliru menyajikan response yang dimaksud
  // untuk 1 origin ke origin lain.
  Vary: 'Origin',
}

// Panggil di awal Deno.serve(async (req) => { ... }) sebelum logic lain,
// supaya preflight OPTIONS langsung dibalas tanpa perlu lolos auth check dulu.
export function handleCorsPreflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }
  return null
}
