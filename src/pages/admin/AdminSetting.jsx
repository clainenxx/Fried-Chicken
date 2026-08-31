import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'

// Kunci baris di tabel `settings` (key-value, lihat 0002_schema_and_rls.sql) —
// nama kunci ini HARUS sama persis dengan yang dibaca `midtrans-webhook`
// (Modul 11, supabase/functions/midtrans-webhook/index.ts) saat kirim email
// notifikasi order baru. Jangan diganti tanpa update Edge Function itu juga.
const SETTING_KEY = 'notification_email'

const IconSetting = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
)
const IconMail = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
    <rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" />
  </svg>
)

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

export default function AdminSetting() {
  const [email, setEmail] = useState('')
  const [savedEmail, setSavedEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [status, setStatus] = useState('')
  const [updatedAt, setUpdatedAt] = useState(null)

  async function loadSetting() {
    setLoading(true)
    const { data, error } = await supabase
      .from('settings')
      .select('value, updated_at')
      .eq('key', SETTING_KEY)
      .maybeSingle()

    if (!error && data) {
      setEmail(data.value || '')
      setSavedEmail(data.value || '')
      setUpdatedAt(data.updated_at)
    }
    setLoading(false)
  }

  useEffect(() => {
    loadSetting()
  }, [])

  const isDirty = email.trim() !== savedEmail

  async function handleSubmit(e) {
    e.preventDefault()
    const trimmed = email.trim()

    if (trimmed && !isValidEmail(trimmed)) {
      setStatus('Gagal: format email tidak valid.')
      return
    }

    setSubmitting(true)
    setStatus('Menyimpan...')
    try {
      // Upsert: baris `notification_email` mungkin belum ada sama sekali kalau
      // ini pertama kalinya owner isi Pengaturan (belum pernah di-insert admin
      // manapun). Kosongkan value (bukan hapus baris) kalau owner mau matikan
      // notifikasi -- midtrans-webhook sudah cek `if (settingRow?.value)`
      // sebelum kirim, jadi value kosong/null otomatis berarti "jangan kirim".
      const { error } = await supabase
        .from('settings')
        .upsert({ key: SETTING_KEY, value: trimmed || null }, { onConflict: 'key' })

      if (error) throw new Error(error.message)

      setSavedEmail(trimmed)
      setStatus(trimmed ? 'Email tujuan notifikasi berhasil disimpan.' : 'Notifikasi email dimatikan (alamat dikosongkan).')
      setUpdatedAt(new Date().toISOString())
    } catch (err) {
      setStatus(`Gagal: ${err.message}`)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-2xl">
      <div className="flex items-center gap-3 mb-6">
        <span className="stat-icon shrink-0 p-2">{IconSetting}</span>
        <div>
          <h1 className="font-display text-2xl text-ink-900 leading-tight">Pengaturan</h1>
          <p className="text-ink-600 text-sm">Atur alamat email tujuan notifikasi order baru.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="surface-card rounded-2xl p-5 md:p-6 space-y-3.5 animate-fade-up">
        <h2 className="font-display text-lg text-ink-900">Email Notifikasi Order Baru</h2>
        <p className="text-sm text-ink-600">
          Setiap kali ada pesanan online yang berhasil dibayar, sistem otomatis mengirim email ringkasan order ke
          alamat ini (via Gmail SMTP — lihat Modul 11) supaya kasir/toko tahu ada pesanan baru masuk.
        </p>

        <div>
          <label className="block text-xs text-ink-600 mb-1">Alamat email tujuan</label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-600">{IconMail}</span>
            <input
              type="email"
              placeholder="toko@contoh.com"
              value={loading ? '' : email}
              disabled={loading}
              onChange={(e) => setEmail(e.target.value)}
              className="field-input has-icon"
            />
          </div>
          <p className="text-xs text-ink-600 mt-1">
            Kosongkan lalu simpan kalau sementara tidak mau menerima email notifikasi order baru.
          </p>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button type="submit" disabled={submitting || loading || !isDirty} className="btn-brand">
            {submitting && <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin-slow" />}
            {submitting ? 'Menyimpan...' : 'Simpan'}
          </button>
          {isDirty && !submitting && (
            <button type="button" onClick={() => setEmail(savedEmail)} className="btn-ghost">
              Batal
            </button>
          )}
        </div>

        {status && <p className="text-sm text-ink-600">{status}</p>}

        {!loading && (
          <p className="text-xs text-ink-600 pt-1 border-t border-ink-900/5">
            Status saat ini:{' '}
            {savedEmail ? (
              <span className="font-medium text-ink-900">notifikasi aktif ke {savedEmail}</span>
            ) : (
              <span className="font-medium text-ink-900">notifikasi email nonaktif (belum diisi)</span>
            )}
            {updatedAt && ` · terakhir diubah ${new Date(updatedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}`}
          </p>
        )}
      </form>
    </div>
  )
}
