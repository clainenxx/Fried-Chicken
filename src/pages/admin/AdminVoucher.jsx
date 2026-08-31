import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'

const EMPTY_FORM = {
  id: null,
  code: '',
  persen_diskon: '',
  min_belanja: '0',
  tanggal_expired: '', // datetime-local string, kosong = tidak expired
  aktif: true,
}

function formatRupiah(value) {
  const n = Number(value) || 0
  return n.toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

// Tabel `vouchers` simpan timestamptz (ISO). Input browser pakai
// datetime-local (format lokal tanpa timezone) — dua fungsi ini konversi
// bolak-balik supaya tidak ketuker jam gara-gara timezone.
function isoToDatetimeLocal(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function datetimeLocalToIso(value) {
  if (!value) return null
  return new Date(value).toISOString()
}

const IconEdit = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
    <path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
)
const IconTrash = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
    <path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
  </svg>
)
const IconTicket = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full">
    <path d="M4 9a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.5a1.5 1.5 0 0 0 0 3V15a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.5a1.5 1.5 0 0 0 0-3z" />
    <path d="M9.5 7v10" strokeDasharray="2 2" />
  </svg>
)

function isExpired(v) {
  return v.tanggal_expired && new Date(v.tanggal_expired) < new Date()
}

export default function AdminVoucher() {
  const [vouchers, setVouchers] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(EMPTY_FORM)
  const [submitting, setSubmitting] = useState(false)
  const [status, setStatus] = useState('')

  const isEditing = form.id !== null

  async function loadVouchers() {
    setLoading(true)
    // Ini query langsung ke tabel `vouchers` sebagai admin (RLS mengizinkan
    // select_admin, lihat 0002_schema_and_rls.sql) — beda dengan validasi
    // voucher di sisi kasir/publik yang lewat RPC `validate_voucher` supaya
    // kode tidak bisa di-enumerasi (ARCHITECTURE.md §5.1).
    const { data, error } = await supabase
      .from('vouchers')
      .select('id, code, persen_diskon, aktif, tanggal_expired, min_belanja, created_at')
      .order('created_at', { ascending: false })
    if (!error) setVouchers(data || [])
    setLoading(false)
  }

  useEffect(() => {
    loadVouchers()
  }, [])

  function resetForm() {
    setForm(EMPTY_FORM)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitting(true)
    setStatus('Menyimpan...')

    try {
      const code = form.code.trim().toUpperCase()
      const persen_diskon = Number(form.persen_diskon)
      const min_belanja = Number(form.min_belanja) || 0

      if (!code) throw new Error('Kode voucher wajib diisi.')
      if (!(persen_diskon > 0 && persen_diskon <= 100)) {
        throw new Error('Persentase diskon harus antara 1-100.')
      }
      if (min_belanja < 0) throw new Error('Minimal belanja tidak boleh negatif.')

      const payload = {
        code,
        persen_diskon,
        min_belanja,
        tanggal_expired: datetimeLocalToIso(form.tanggal_expired),
        aktif: form.aktif,
      }

      const query = isEditing
        ? supabase.from('vouchers').update(payload).eq('id', form.id)
        : supabase.from('vouchers').insert(payload)

      const { error } = await query
      if (error) {
        // Kode 23505 = unique_violation -> code sudah dipakai voucher lain.
        if (error.code === '23505') throw new Error(`Kode "${code}" sudah dipakai voucher lain.`)
        throw new Error(error.message)
      }

      setStatus(isEditing ? 'Voucher berhasil diupdate.' : 'Voucher berhasil ditambahkan.')
      resetForm()
      loadVouchers()
    } catch (err) {
      setStatus(`Gagal: ${err.message}`)
    } finally {
      setSubmitting(false)
    }
  }

  function handleEdit(v) {
    setForm({
      id: v.id,
      code: v.code,
      persen_diskon: String(v.persen_diskon),
      min_belanja: String(v.min_belanja),
      tanggal_expired: isoToDatetimeLocal(v.tanggal_expired),
      aktif: v.aktif,
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleToggleAktif(v) {
    const { error } = await supabase.from('vouchers').update({ aktif: !v.aktif }).eq('id', v.id)
    if (error) {
      alert(`Gagal mengubah status: ${error.message}`)
      return
    }
    loadVouchers()
  }

  async function handleDelete(v) {
    if (!confirm(`Yakin hapus voucher "${v.code}"? Aksi ini tidak bisa dibatalkan.`)) return
    const { error } = await supabase.from('vouchers').delete().eq('id', v.id)
    if (error) {
      // Kalau voucher sudah pernah dipakai di orders (FK voucher_id), delete
      // akan gagal karena constraint — arahkan admin nonaktifkan saja, bukan hapus.
      alert(`Gagal menghapus: ${error.message}\n\nKalau voucher ini sudah pernah dipakai di transaksi, nonaktifkan saja daripada dihapus.`)
      return
    }
    if (form.id === v.id) resetForm()
    loadVouchers()
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <span className="stat-icon p-2">{IconTicket}</span>
        <div>
          <h1 className="font-display text-2xl text-ink-900 leading-tight">Manajemen Voucher</h1>
          <p className="text-ink-600 text-sm">{vouchers.length} voucher terdaftar</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="surface-card rounded-2xl p-5 md:p-6 mb-6 space-y-3.5 animate-fade-up">
        <h2 className="font-display text-lg text-ink-900">
          {isEditing ? 'Edit Voucher' : 'Tambah Voucher Baru'}
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <input
            required placeholder="Kode voucher (mis. AGUSTUS17)"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            className="field-input uppercase"
          />
          <input
            required type="number" min="1" max="100" step="1" placeholder="Diskon (%)"
            value={form.persen_diskon}
            onChange={(e) => setForm({ ...form, persen_diskon: e.target.value })}
            className="field-input"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-ink-600 mb-1">Minimal belanja (Rp, opsional)</label>
            <input
              type="number" min="0" step="1000" placeholder="0"
              value={form.min_belanja}
              onChange={(e) => setForm({ ...form, min_belanja: e.target.value })}
              className="field-input"
            />
          </div>
          <div>
            <label className="block text-xs text-ink-600 mb-1">Berlaku sampai (opsional)</label>
            <input
              type="datetime-local"
              value={form.tanggal_expired}
              onChange={(e) => setForm({ ...form, tanggal_expired: e.target.value })}
              className="field-input"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-ink-900 pt-1">
          <input
            type="checkbox" checked={form.aktif}
            onChange={(e) => setForm({ ...form, aktif: e.target.checked })}
            className="accent-brand-red-500 w-4 h-4"
          />
          Aktif (bisa dipakai kasir & customer online)
        </label>

        <div className="flex items-center gap-3 pt-1">
          <button type="submit" disabled={submitting} className="btn-brand">
            {submitting && (
              <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin-slow" />
            )}
            {submitting ? 'Menyimpan...' : isEditing ? 'Update Voucher' : 'Tambah Voucher'}
          </button>
          {isEditing && (
            <button type="button" onClick={resetForm} className="btn-ghost">
              Batal edit
            </button>
          )}
        </div>
        {status && <p className="text-sm text-ink-600">{status}</p>}
      </form>

      {/* Desktop: tabel. Mobile: kartu (supaya tidak perlu scroll horizontal). */}
      <div className="surface-card rounded-2xl overflow-hidden hidden md:block">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-ink-900/10">
              <th className="p-3 text-sm text-ink-600">Kode</th>
              <th className="p-3 text-sm text-ink-600">Diskon</th>
              <th className="p-3 text-sm text-ink-600">Min. Belanja</th>
              <th className="p-3 text-sm text-ink-600">Berlaku Sampai</th>
              <th className="p-3 text-sm text-ink-600">Status</th>
              <th className="p-3 text-sm text-ink-600"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-ink-600 text-sm">Memuat...</td>
              </tr>
            )}
            {!loading && vouchers.map((v) => (
              <tr key={v.id} className="data-row border-b border-ink-900/5 last:border-0">
                <td className="p-3 font-mono text-sm font-medium text-ink-900">{v.code}</td>
                <td className="p-3 text-sm font-medium text-brand-red-600">{v.persen_diskon}%</td>
                <td className="p-3 text-sm">{v.min_belanja > 0 ? formatRupiah(v.min_belanja) : '-'}</td>
                <td className="p-3 text-sm">
                  {v.tanggal_expired
                    ? new Date(v.tanggal_expired).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
                    : 'Tanpa batas'}
                </td>
                <td className="p-3">
                  <button
                    onClick={() => handleToggleAktif(v)}
                    className={`badge-status ${v.aktif && !isExpired(v) ? 'badge-status--on' : 'badge-status--off'}`}
                  >
                    {isExpired(v) ? 'Kedaluwarsa' : v.aktif ? 'Aktif' : 'Nonaktif'}
                  </button>
                </td>
                <td className="p-3 whitespace-nowrap">
                  <button onClick={() => handleEdit(v)} className="inline-flex items-center gap-1 text-ink-900 text-sm hover:text-brand-red-600 transition-colors mr-3">
                    {IconEdit} Edit
                  </button>
                  <button onClick={() => handleDelete(v)} className="inline-flex items-center gap-1 text-brand-red-600 text-sm hover:text-brand-red-700 transition-colors">
                    {IconTrash} Hapus
                  </button>
                </td>
              </tr>
            ))}
            {!loading && vouchers.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-ink-600 text-sm">
                  Belum ada voucher.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="md:hidden space-y-3">
        {loading && <p className="text-center text-ink-600 text-sm py-4">Memuat...</p>}
        {!loading && vouchers.map((v) => (
          <div key={v.id} className="surface-card rounded-2xl p-4 animate-fade-up">
            <div className="flex items-start justify-between gap-2">
              <p className="font-mono font-medium text-ink-900">{v.code}</p>
              <button
                onClick={() => handleToggleAktif(v)}
                className={`badge-status shrink-0 ${v.aktif && !isExpired(v) ? 'badge-status--on' : 'badge-status--off'}`}
              >
                {isExpired(v) ? 'Kedaluwarsa' : v.aktif ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>
            <p className="text-sm font-medium text-brand-red-600 mt-1">-{v.persen_diskon}%</p>
            <p className="text-xs text-ink-600 mt-0.5">
              Min. belanja: {v.min_belanja > 0 ? formatRupiah(v.min_belanja) : '-'}
            </p>
            <p className="text-xs text-ink-600">
              Berlaku sampai: {v.tanggal_expired ? new Date(v.tanggal_expired).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : 'Tanpa batas'}
            </p>
            <div className="flex items-center gap-4 mt-2.5">
              <button onClick={() => handleEdit(v)} className="inline-flex items-center gap-1 text-ink-900 text-sm">
                {IconEdit} Edit
              </button>
              <button onClick={() => handleDelete(v)} className="inline-flex items-center gap-1 text-brand-red-600 text-sm">
                {IconTrash} Hapus
              </button>
            </div>
          </div>
        ))}
        {!loading && vouchers.length === 0 && (
          <p className="text-center text-ink-600 text-sm py-4">Belum ada voucher.</p>
        )}
      </div>
    </div>
  )
}
