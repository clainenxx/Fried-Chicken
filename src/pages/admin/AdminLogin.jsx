import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { login } from '../../features/auth/authApi'

export default function AdminLogin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(email, password)
      navigate('/admin')
    } catch {
      setError('Email atau password salah.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10 relative overflow-hidden">
      {/* Aksen dekoratif — ringan, cuma 2 blob radial statis (bukan blur berat) */}
      <div className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full bg-brand-yellow-400/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-white/10 blur-3xl" />

      <form
        onSubmit={handleSubmit}
        className="animate-fade-up glass-light rounded-3xl p-8 w-full max-w-sm relative"
      >
        <div className="w-14 h-14 rounded-2xl bg-gradient-brand flex items-center justify-center shadow-lg shadow-black/20 mb-5 mx-auto">
          <span className="text-2xl">🍗</span>
        </div>

        <h1 className="font-display text-2xl text-ink-900 mb-1 text-center">Login Admin</h1>
        <p className="text-ink-600 text-sm mb-7 text-center">Kelola produk, banner, voucher, dan laporan</p>

        <label className="block text-sm font-medium text-ink-900 mb-1.5" htmlFor="email">Email</label>
        <input
          id="email" type="email" required value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="nama@ayamku.com"
          className="field-input mb-4"
        />

        <label className="block text-sm font-medium text-ink-900 mb-1.5" htmlFor="password">Password</label>
        <input
          id="password" type="password" required value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          className="field-input mb-5"
        />

        {error && (
          <p className="text-brand-red-600 text-sm mb-4 bg-brand-red-50 border border-brand-red-100 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <button type="submit" disabled={loading} className="btn-brand w-full">
          {loading && <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin-slow" />}
          {loading ? 'Memproses...' : 'Masuk'}
        </button>

        <Link to="/" className="block text-center text-xs text-ink-600 hover:text-ink-900 mt-6 transition-colors">
          ← Kembali ke halaman utama
        </Link>
      </form>
    </div>
  )
}
