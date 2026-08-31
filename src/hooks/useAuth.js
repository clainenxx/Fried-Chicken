import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

// Hook tunggal untuk seluruh app: kasih tahu siapa yang login (session)
// dan apa role-nya (profile). Dipakai oleh RequireRole dan halaman manapun
// yang perlu tahu identitas user saat ini.
export function useAuth() {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true

    async function loadProfile(userId) {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, role')
        .eq('id', userId)
        .single()
      if (!error && mounted) setProfile(data)
    }

    async function init() {
      const { data: { session: current } } = await supabase.auth.getSession()
      if (!mounted) return
      setSession(current)
      if (current) await loadProfile(current.user.id)
      if (mounted) setLoading(false)
    }

    init()

    const { data: listener } = supabase.auth.onAuthStateChange((_event, current) => {
      setSession(current)
      if (current) {
        loadProfile(current.user.id)
      } else {
        setProfile(null)
      }
    })

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [])

  return { session, profile, loading, isLoggedIn: !!session }
}
