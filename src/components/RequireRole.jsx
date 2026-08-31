import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

// Bungkus route /kasir/* dan /admin/* dengan komponen ini.
// role="admin" -> hanya admin yang boleh masuk.
// role="kasir" -> kasir DAN admin boleh masuk (admin akses semua).
export default function RequireRole({ role, children }) {
  const { isLoggedIn, profile, loading } = useAuth()

  if (loading) {
    return <div className="p-6 text-ink-900">Memuat...</div>
  }

  if (!isLoggedIn) {
    const loginPath = role === 'admin' ? '/admin/login' : '/kasir/login'
    return <Navigate to={loginPath} replace />
  }

  const allowed = profile?.role === role || (role === 'kasir' && profile?.role === 'admin')

  if (!allowed) {
    return (
      <div className="p-6 text-ink-900">
        Akses ditolak. Halaman ini khusus role <strong>{role}</strong>.
      </div>
    )
  }

  return children
}
