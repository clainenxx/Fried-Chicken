import { useRef, useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { compressImage } from '../../lib/imageCompress'

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const EMPTY_FORM = {
  id: null,
  judul: '',
  link: '',
  urutan: '0',
  gambar_url: '',
  aktif: true,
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
const IconUpload = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
    <path d="M12 15V3" /><path d="m7 8 5-5 5 5" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
  </svg>
)
const IconBanner = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full">
    <rect x="3" y="5" width="18" height="12" rx="2" /><path d="m3 15 5-4 4 3 5-5 4 3" />
  </svg>
)

export default function AdminBanner() {
  const [banners, setBanners] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(EMPTY_FORM)
  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState('')
  const [compressing, setCompressing] = useState(false)
  // { originalBytes, compressedBytes } | null -- feedback visual ke admin.
  const [compressInfo, setCompressInfo] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [status, setStatus] = useState('')
  const fileInputRef = useRef(null)

  const isEditing = form.id !== null

  async function loadBanners() {
    setLoading(true)
    const { data, error } = await supabase
      .from('banners')
      .select('id, gambar_url, judul, link, urutan, aktif, created_at')
      .order('urutan', { ascending: true })
    if (!error) setBanners(data || [])
    setLoading(false)
  }

  useEffect(() => {
    loadBanners()
  }, [])

  function resetForm() {
    setForm(EMPTY_FORM)
    setImageFile(null)
    setImagePreview('')
    setCompressInfo(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // Preview tampil langsung dari file asli (tidak ada jeda), tapi
  // `imageFile` yang benar-benar diupload adalah hasil kompresi -- lihat
  // imageCompress.js. Banner direkomendasikan lebar 1600px (rasio 4:1),
  // jadi maxDimension dibuat lebih besar dari gambar produk.
  async function handlePickFile(e) {
    const file = e.target.files?.[0]
    if (!file) return

    setImagePreview(URL.createObjectURL(file))
    setImageFile(file)
    setCompressInfo(null)
    setCompressing(true)
    try {
      const compressed = await compressImage(file, { maxDimension: 1600 })
      setImageFile(compressed)
      if (compressed !== file) {
        setCompressInfo({ originalBytes: file.size, compressedBytes: compressed.size })
      }
    } finally {
      setCompressing(false)
    }
  }

  // Sama alurnya dengan upload gambar produk (Modul 3): minta presigned URL dari
  // Edge Function `product-image-upload` (folder "banners"), lalu PUT langsung ke R2.
  async function uploadImageIfNeeded() {
    if (!imageFile) return form.gambar_url || null

    setUploading(true)
    try {
      const { data, error } = await supabase.functions.invoke('product-image-upload', {
        body: {
          filename: imageFile.name,
          content_type: imageFile.type,
          folder: 'banners',
        },
      })

      if (error || data?.error) {
        throw new Error(data?.error || error.message)
      }

      const putRes = await fetch(data.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': imageFile.type },
        body: imageFile,
      })

      if (!putRes.ok) {
        throw new Error('Upload ke R2 gagal (status ' + putRes.status + ')')
      }

      return data.publicUrl
    } finally {
      setUploading(false)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitting(true)
    setStatus('Menyimpan...')

    try {
      const gambar_url = await uploadImageIfNeeded()
      if (!gambar_url) {
        throw new Error('Gambar banner wajib diupload.')
      }

      const payload = {
        gambar_url,
        judul: form.judul.trim() || null,
        link: form.link.trim() || null,
        urutan: Number(form.urutan) || 0,
        aktif: form.aktif,
      }

      const query = isEditing
        ? supabase.from('banners').update(payload).eq('id', form.id)
        : supabase.from('banners').insert(payload)

      const { error } = await query
      if (error) throw new Error(error.message)

      setStatus(isEditing ? 'Banner berhasil diupdate.' : 'Banner berhasil ditambahkan.')
      resetForm()
      loadBanners()
    } catch (err) {
      setStatus(`Gagal: ${err.message}`)
    } finally {
      setSubmitting(false)
    }
  }

  function handleEdit(banner) {
    setForm({
      id: banner.id,
      judul: banner.judul || '',
      link: banner.link || '',
      urutan: String(banner.urutan),
      gambar_url: banner.gambar_url,
      aktif: banner.aktif,
    })
    setImageFile(null)
    setImagePreview(banner.gambar_url)
    setCompressInfo(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleToggleAktif(banner) {
    const { error } = await supabase
      .from('banners')
      .update({ aktif: !banner.aktif })
      .eq('id', banner.id)
    if (error) {
      alert(`Gagal mengubah status: ${error.message}`)
      return
    }
    loadBanners()
  }

  async function handleDelete(banner) {
    if (!confirm('Yakin hapus banner ini? Aksi ini tidak bisa dibatalkan.')) return
    const { error } = await supabase.from('banners').delete().eq('id', banner.id)
    if (error) {
      alert(`Gagal menghapus: ${error.message}`)
      return
    }
    if (form.id === banner.id) resetForm()
    loadBanners()
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <span className="stat-icon p-2">{IconBanner}</span>
        <div>
          <h1 className="font-display text-2xl text-ink-900 leading-tight">Manajemen Banner</h1>
          <p className="text-ink-600 text-sm">{banners.length} banner terdaftar</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="surface-card rounded-2xl p-5 md:p-6 mb-6 space-y-3.5 animate-fade-up">
        <h2 className="font-display text-lg text-ink-900">
          {isEditing ? 'Edit Banner' : 'Tambah Banner Baru'}
        </h2>

        <div>
          <label className="block text-sm font-medium text-ink-900 mb-1.5">
            Gambar banner <span className="text-ink-600 font-normal">(disarankan rasio 4:1, mis. 1600×400px)</span>
          </label>
          <label className="dropzone flex items-center gap-4 p-4 cursor-pointer">
            {imagePreview ? (
              <img
                src={imagePreview} alt="Preview"
                className="h-16 w-28 object-cover rounded-lg border border-ink-900/10 shrink-0"
              />
            ) : (
              <span className="h-16 w-28 rounded-lg bg-white/70 flex items-center justify-center text-ink-600 shrink-0">
                {IconUpload}
              </span>
            )}
            <span className="text-sm text-ink-600">
              <span className="text-brand-red-600 font-medium">Klik untuk pilih gambar</span>
              <br />JPG, PNG, atau WEBP
              {compressing && <><br /><span className="text-ink-500">Mengompres gambar...</span></>}
              {!compressing && compressInfo && (
                <><br /><span className="text-emerald-600">
                  {formatBytes(compressInfo.originalBytes)} → {formatBytes(compressInfo.compressedBytes)}{' '}
                  ({Math.round((1 - compressInfo.compressedBytes / compressInfo.originalBytes) * 100)}% lebih kecil)
                </span></>
              )}
            </span>
            <input
              ref={fileInputRef}
              type="file" accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handlePickFile}
              className="hidden"
            />
          </label>
        </div>

        <input
          placeholder="Judul (opsional, mis. Promo Merdeka)"
          value={form.judul}
          onChange={(e) => setForm({ ...form, judul: e.target.value })}
          className="field-input"
        />

        <input
          placeholder="Link tujuan saat banner diklik (opsional)"
          value={form.link}
          onChange={(e) => setForm({ ...form, link: e.target.value })}
          className="field-input"
        />

        <div className="grid grid-cols-2 gap-3 items-center">
          <input
            type="number" min="0" placeholder="Urutan tampil (0 = paling depan)"
            value={form.urutan}
            onChange={(e) => setForm({ ...form, urutan: e.target.value })}
            className="field-input"
          />
          <label className="flex items-center gap-2 text-sm text-ink-900">
            <input
              type="checkbox" checked={form.aktif}
              onChange={(e) => setForm({ ...form, aktif: e.target.checked })}
              className="accent-brand-red-500 w-4 h-4"
            />
            Aktif (tampil di halaman publik)
          </label>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button type="submit" disabled={submitting || uploading || compressing} className="btn-brand">
            {(uploading || submitting || compressing) && (
              <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin-slow" />
            )}
            {compressing ? 'Mengompres gambar...' : uploading ? 'Mengupload gambar...' : submitting ? 'Menyimpan...' : isEditing ? 'Update Banner' : 'Tambah Banner'}
          </button>
          {isEditing && (
            <button type="button" onClick={resetForm} className="btn-ghost">
              Batal edit
            </button>
          )}
        </div>
        {status && <p className="text-sm text-ink-600">{status}</p>}
      </form>

      <div className="surface-card rounded-2xl overflow-hidden hidden md:block">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-ink-900/10">
              <th className="p-3 text-sm text-ink-600"></th>
              <th className="p-3 text-sm text-ink-600">Judul</th>
              <th className="p-3 text-sm text-ink-600">Urutan</th>
              <th className="p-3 text-sm text-ink-600">Status</th>
              <th className="p-3 text-sm text-ink-600"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={5} className="p-4 text-center text-ink-600 text-sm">Memuat...</td>
              </tr>
            )}
            {!loading && banners.map((b) => (
              <tr key={b.id} className="data-row border-b border-ink-900/5 last:border-0">
                <td className="p-3">
                  <img src={b.gambar_url} alt={b.judul || 'Banner'} className="h-10 w-16 object-cover rounded-md" />
                </td>
                <td className="p-3">
                  <div className="font-medium text-ink-900">{b.judul || '(tanpa judul)'}</div>
                  {b.link && <div className="text-xs text-ink-600">{b.link}</div>}
                </td>
                <td className="p-3 text-sm">{b.urutan}</td>
                <td className="p-3">
                  <button
                    onClick={() => handleToggleAktif(b)}
                    className={`badge-status ${b.aktif ? 'badge-status--on' : 'badge-status--off'}`}
                  >
                    {b.aktif ? 'Aktif' : 'Nonaktif'}
                  </button>
                </td>
                <td className="p-3 whitespace-nowrap">
                  <button onClick={() => handleEdit(b)} className="inline-flex items-center gap-1 text-ink-900 text-sm hover:text-brand-red-600 transition-colors mr-3">
                    {IconEdit} Edit
                  </button>
                  <button onClick={() => handleDelete(b)} className="inline-flex items-center gap-1 text-brand-red-600 text-sm hover:text-brand-red-700 transition-colors">
                    {IconTrash} Hapus
                  </button>
                </td>
              </tr>
            ))}
            {!loading && banners.length === 0 && (
              <tr>
                <td colSpan={5} className="p-4 text-center text-ink-600 text-sm">
                  Belum ada banner.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="md:hidden space-y-3">
        {loading && <p className="text-center text-ink-600 text-sm py-4">Memuat...</p>}
        {!loading && banners.map((b) => (
          <div key={b.id} className="surface-card rounded-2xl p-4 animate-fade-up">
            <img src={b.gambar_url} alt={b.judul || 'Banner'} className="w-full aspect-[4/1] object-cover rounded-lg mb-3" />
            <div className="flex items-start justify-between gap-2">
              <p className="font-medium text-ink-900 truncate">{b.judul || '(tanpa judul)'}</p>
              <button
                onClick={() => handleToggleAktif(b)}
                className={`badge-status shrink-0 ${b.aktif ? 'badge-status--on' : 'badge-status--off'}`}
              >
                {b.aktif ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>
            <p className="text-xs text-ink-600">Urutan: {b.urutan}</p>
            <div className="flex items-center gap-4 mt-2">
              <button onClick={() => handleEdit(b)} className="inline-flex items-center gap-1 text-ink-900 text-sm">
                {IconEdit} Edit
              </button>
              <button onClick={() => handleDelete(b)} className="inline-flex items-center gap-1 text-brand-red-600 text-sm">
                {IconTrash} Hapus
              </button>
            </div>
          </div>
        ))}
        {!loading && banners.length === 0 && (
          <p className="text-center text-ink-600 text-sm py-4">Belum ada banner.</p>
        )}
      </div>
    </div>
  )
}
