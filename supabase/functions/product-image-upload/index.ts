// Edge Function: product-image-upload
// Dipanggil dari /admin/produk (dan nanti /admin/banner di Modul 4) untuk
// dapat presigned URL upload gambar langsung ke Cloudflare R2 dari browser.
// Kredensial R2 TIDAK PERNAH ada di frontend — hanya di sini (server-side),
// sesuai ARCHITECTURE.md §5.6.
//
// Alur:
// 1. Frontend kirim { filename, content_type, folder } ke function ini.
// 2. Function verifikasi caller adalah admin yang login (sama seperti manage-staff).
// 3. Function generate object key unik + presigned PUT URL (berlaku 5 menit).
// 4. Frontend PUT file langsung ke `uploadUrl` (browser -> R2, tidak lewat server kita).
// 5. Frontend simpan `publicUrl` yang dikembalikan ke kolom `gambar_url` di Postgres.
//
// Env var yang dibutuhkan (Supabase Dashboard -> Edge Functions -> Secrets):
// - SUPABASE_URL              (otomatis tersedia)
// - SUPABASE_ANON_KEY         (otomatis tersedia)
// - R2_ACCOUNT_ID             (Cloudflare account ID)
// - R2_ACCESS_KEY_ID          (R2 API token access key)
// - R2_SECRET_ACCESS_KEY      (R2 API token secret key)
// - R2_BUCKET_NAME            (nama bucket R2, mis. "ayamku-assets")
// - R2_PUBLIC_BASE_URL        (domain publik bucket, mis. "https://assets.ayamku.com" —
//                               sama nilainya dengan VITE_R2_PUBLIC_BASE_URL di frontend,
//                               tapi harus diset ULANG di sini karena secrets Edge Function
//                               terpisah dari env Vite/Netlify)
//                               PENTING: jangan pakai domain default R2 (pub-xxxx.r2.dev) —
//                               sering diblokir ISP Indonesia tanpa VPN. Pakai custom domain
//                               atau Cloudflare Worker yang di-bind ke bucket R2 sebagai proxy.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { AwsClient } from 'https://esm.sh/aws4fetch@1.0.20'
import { CORS_HEADERS, handleCorsPreflight } from '../_shared/cors.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!

const R2_ACCOUNT_ID = Deno.env.get('R2_ACCOUNT_ID')!
const R2_ACCESS_KEY_ID = Deno.env.get('R2_ACCESS_KEY_ID')!
const R2_SECRET_ACCESS_KEY = Deno.env.get('R2_SECRET_ACCESS_KEY')!
const R2_BUCKET_NAME = Deno.env.get('R2_BUCKET_NAME')!
const R2_PUBLIC_BASE_URL = Deno.env.get('R2_PUBLIC_BASE_URL')!

// Folder yang diizinkan — cegah caller nulis object key sembarangan di bucket.
const ALLOWED_FOLDERS = ['products', 'banners']

// Tipe gambar yang diizinkan, batasi ukuran nama file, dst.
const ALLOWED_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const MAX_FILENAME_LENGTH = 100

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  })
}

function sanitizeFilename(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]/g, '-')
    .slice(0, MAX_FILENAME_LENGTH)
}

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req)
  if (preflight) return preflight

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return json({ error: 'Unauthorized' }, 401)

    // Verifikasi siapa yang manggil & apa role-nya (sama pola dengan manage-staff).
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

    if (callerProfile?.role !== 'admin') {
      return json({ error: 'Hanya admin yang boleh upload gambar' }, 403)
    }

    const body = await req.json()
    const { filename, content_type, folder } = body

    if (!filename || typeof filename !== 'string') {
      return json({ error: 'filename wajib diisi' }, 400)
    }
    if (!ALLOWED_CONTENT_TYPES.includes(content_type)) {
      return json({ error: `content_type harus salah satu dari: ${ALLOWED_CONTENT_TYPES.join(', ')}` }, 400)
    }
    if (!ALLOWED_FOLDERS.includes(folder)) {
      return json({ error: `folder harus salah satu dari: ${ALLOWED_FOLDERS.join(', ')}` }, 400)
    }

    const safeName = sanitizeFilename(filename)
    // Object key unik: folder/uuid-nama-asli.ext — supaya tidak pernah tabrakan
    // dan tidak bisa dipakai untuk menebak/overwrite file admin lain.
    const objectKey = `${folder}/${crypto.randomUUID()}-${safeName}`

    const r2 = new AwsClient({
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
      service: 's3',
      region: 'auto',
    })

    const endpoint = `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET_NAME}/${objectKey}`

    // Presigned PUT URL, berlaku 5 menit — cukup untuk browser langsung upload
    // dari halaman admin tanpa file lewat server kita sama sekali.
    const signedRequest = await r2.sign(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': content_type },
      aws: { signQuery: true },
      // 5 menit
      // (aws4fetch pakai query param X-Amz-Expires lewat opsi ini)
      // @ts-ignore -- expiresIn didukung aws4fetch meski tidak selalu ada di type def lama
      expiresIn: 300,
    })

    return json({
      uploadUrl: signedRequest.url,
      objectKey,
      publicUrl: `${R2_PUBLIC_BASE_URL.replace(/\/$/, '')}/${objectKey}`,
    })
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})
