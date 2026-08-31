import { createClient } from '@supabase/supabase-js'

// Anon key aman dipakai di frontend karena akses data diatur lewat
// RLS (Row Level Security) di Supabase, bukan lewat kerahasiaan key ini.
// Service role key TIDAK PERNAH boleh ada di file ini / di frontend mana pun.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.error(
    'Supabase env belum diisi. Cek file .env (lihat .env.example) — ' +
    'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY wajib ada.'
  )
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
