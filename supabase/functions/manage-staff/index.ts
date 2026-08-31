// Edge Function: manage-staff
// Dipanggil dari /admin/kasir untuk menambah/menghapus akun kasir & admin.
// Hanya user dengan role 'admin' yang boleh menjalankan aksi ini — dicek di
// server (bukan dipercaya dari frontend), sesuai WORKFLOW.md & AGENTS.md.
//
// Env var yang dibutuhkan (diset di Supabase Dashboard -> Edge Functions -> Secrets):
// - SUPABASE_URL              (otomatis tersedia)
// - SUPABASE_ANON_KEY         (otomatis tersedia)
// - SUPABASE_SERVICE_ROLE_KEY (WAJIB diset manual, JANGAN pernah bocor ke frontend)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { CORS_HEADERS, handleCorsPreflight } from '../_shared/cors.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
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
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return json({ error: 'Unauthorized' }, 401)

    // Client dengan token si pemanggil -> dipakai untuk verifikasi
    // "siapa yang manggil" dan "apa role-nya", TIDAK dipakai untuk operasi admin.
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
      return json({ error: 'Hanya admin yang boleh mengelola akun staff' }, 403)
    }

    const body = await req.json()
    const { action } = body

    // Client dengan service role -> HANYA dipakai di sini, di server,
    // setelah verifikasi role admin di atas berhasil.
    const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

    if (action === 'create') {
      const { full_name, email, password, role } = body
      if (!full_name || !email || !password || !['admin', 'kasir'].includes(role)) {
        return json({ error: 'Data tidak lengkap atau role tidak valid' }, 400)
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      })
      if (createErr) return json({ error: createErr.message }, 400)

      const { error: profileErr } = await adminClient.from('profiles').insert({
        id: created.user.id,
        full_name,
        email,
        role,
      })
      if (profileErr) {
        // Rollback: kalau insert profile gagal, hapus lagi auth user-nya
        // supaya tidak ada akun "setengah jadi" tanpa profile.
        await adminClient.auth.admin.deleteUser(created.user.id)
        return json({ error: profileErr.message }, 400)
      }

      return json({ success: true })
    }

    if (action === 'delete') {
      const { staff_id } = body
      if (!staff_id) return json({ error: 'staff_id wajib diisi' }, 400)
      if (staff_id === user.id) {
        return json({ error: 'Tidak bisa menghapus akun sendiri' }, 400)
      }

      const { error: delErr } = await adminClient.auth.admin.deleteUser(staff_id)
      if (delErr) return json({ error: delErr.message }, 400)

      return json({ success: true })
    }

    return json({ error: 'Action tidak dikenal' }, 400)
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})
