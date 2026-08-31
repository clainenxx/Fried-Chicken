import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'

const IconTrash = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
    <path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
  </svg>
)
const IconStaff = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full">
    <circle cx="12" cy="8" r="3.2" /><path d="M5 21c0-3.9 3.1-7 7-7s7 3.1 7 7" />
  </svg>
)

export default function AdminKasir() {
  const [staff, setStaff] = useState([])
  const [form, setForm] = useState({ full_name: '', email: '', password: '', role: 'kasir' })
  const [status, setStatus] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function loadStaff() {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, email, role, created_at')
      .order('created_at', { ascending: false })
    if (!error) setStaff(data || [])
  }

  useEffect(() => {
    loadStaff()
  }, [])

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitting(true)
    setStatus('Menyimpan...')

    const { data, error } = await supabase.functions.invoke('manage-staff', {
      body: { action: 'create', ...form },
    })

    setSubmitting(false)

    if (error || data?.error) {
      setStatus(`Gagal: ${data?.error || error.message}`)
      return
    }

    setStatus('Akun berhasil ditambahkan.')
    setForm({ full_name: '', email: '', password: '', role: 'kasir' })
    loadStaff()
  }

  async function handleDelete(staffId) {
    if (!confirm('Yakin hapus akun ini? Aksi ini tidak bisa dibatalkan.')) return

    const { data, error } = await supabase.functions.invoke('manage-staff', {
      body: { action: 'delete', staff_id: staffId },
    })

    if (error || data?.error) {
      alert(`Gagal menghapus: ${data?.error || error.message}`)
      return
    }
    loadStaff()
  }

  return (
    <div className="max-w-2xl">
      <div className="flex items-center gap-3 mb-6">
        <span className="stat-icon p-2">{IconStaff}</span>
        <div>
          <h1 className="font-display text-2xl text-ink-900 leading-tight">Kelola Akun Kasir & Admin</h1>
          <p className="text-ink-600 text-sm">{staff.length} akun terdaftar</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="surface-card rounded-2xl p-5 md:p-6 mb-6 space-y-3.5 animate-fade-up">
        <input
          required placeholder="Nama lengkap" value={form.full_name}
          onChange={(e) => setForm({ ...form, full_name: e.target.value })}
          className="field-input"
        />
        <input
          required type="email" placeholder="Email" value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          className="field-input"
        />
        <input
          required type="password" placeholder="Password sementara (min. 6 karakter)"
          value={form.password} minLength={6}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          className="field-input"
        />
        <select
          value={form.role}
          onChange={(e) => setForm({ ...form, role: e.target.value })}
          className="field-input"
        >
          <option value="kasir">Kasir</option>
          <option value="admin">Admin</option>
        </select>
        <button type="submit" disabled={submitting} className="btn-brand">
          {submitting && <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin-slow" />}
          {submitting ? 'Menyimpan...' : 'Tambah Akun'}
        </button>
        {status && <p className="text-sm text-ink-600">{status}</p>}
      </form>

      <div className="surface-card rounded-2xl overflow-hidden hidden md:block">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-ink-900/10">
              <th className="p-3 text-sm text-ink-600">Nama</th>
              <th className="p-3 text-sm text-ink-600">Email</th>
              <th className="p-3 text-sm text-ink-600">Role</th>
              <th className="p-3 text-sm text-ink-600"></th>
            </tr>
          </thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.id} className="data-row border-b border-ink-900/5 last:border-0">
                <td className="p-3 text-ink-900">{s.full_name}</td>
                <td className="p-3 text-ink-900">{s.email}</td>
                <td className="p-3 capitalize">
                  <span className="badge-status badge-status--on">{s.role}</span>
                </td>
                <td className="p-3">
                  <button onClick={() => handleDelete(s.id)} className="inline-flex items-center gap-1 text-brand-red-600 text-sm hover:text-brand-red-700 transition-colors">
                    {IconTrash} Hapus
                  </button>
                </td>
              </tr>
            ))}
            {staff.length === 0 && (
              <tr>
                <td colSpan={4} className="p-4 text-center text-ink-600 text-sm">
                  Belum ada akun staff.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="md:hidden space-y-3">
        {staff.map((s) => (
          <div key={s.id} className="surface-card rounded-2xl p-4 flex items-center justify-between gap-3 animate-fade-up">
            <div className="min-w-0">
              <p className="font-medium text-ink-900 truncate">{s.full_name}</p>
              <p className="text-xs text-ink-600 truncate">{s.email}</p>
              <span className="badge-status badge-status--on mt-1.5">{s.role}</span>
            </div>
            <button onClick={() => handleDelete(s.id)} className="inline-flex items-center gap-1 text-brand-red-600 text-sm shrink-0">
              {IconTrash} Hapus
            </button>
          </div>
        ))}
        {staff.length === 0 && (
          <p className="text-center text-ink-600 text-sm py-4">Belum ada akun staff.</p>
        )}
      </div>
    </div>
  )
}
