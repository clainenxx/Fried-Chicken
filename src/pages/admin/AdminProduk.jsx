import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { compressImage } from '../../lib/imageCompress'

const KATEGORI_OPTIONS = ['Paha Atas', 'Paha Bawah', 'Dada', 'Sayap', 'Lainnya']

const EMPTY_FORM = {
  id: null,
  nama: '',
  deskripsi: '',
  harga: '',
  kategori: KATEGORI_OPTIONS[0],
  flavors: 'Original, Pedas',
  gambar_url: '',
  aktif: true,
}

function formatRupiah(value) {
  const n = Number(value) || 0
  return n.toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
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
const IconBox = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-full h-full">
    <path d="M20 7 12 3 4 7v10l8 4 8-4z" /><path d="M4 7l8 4 8-4" /><path d="M12 11v10" />
  </svg>
)

export default function AdminProduk() {
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(EMPTY_FORM)
  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState('')
  const [compressing, setCompressing] = useState(false)
  // { originalBytes, compressedBytes } | null -- cuma buat feedback visual
  // ke admin, membuktikan kompresi beneran mengecilkan filenya.
  const [compressInfo, setCompressInfo] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [status, setStatus] = useState('')
  const fileInputRef = useRef(null)

  const isEditing = form.id !== null

  async function loadProducts() {
    setLoading(true)
    const { data, error } = await supabase
      .from('products')
      .select('id, nama, deskripsi, harga, kategori, flavors, gambar_url, aktif, created_at')
      .order('created_at', { ascending: false })
    if (!error) setProducts(data || [])
    setLoading(false)
  }

  useEffect(() => {
    loadProducts()
  }, [])

  function resetForm() {
    setForm(EMPTY_FORM)
    setImageFile(null)
    setImagePreview('')
    setCompressInfo(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // Preview tampil langsung dari file asli (supaya tidak ada jeda), tapi
  // `imageFile` yang benar-benar dikirim saat submit adalah hasil kompresi
  // -- lihat imageCompress.js untuk alasan kenapa kompresi dilakukan di
  // sini (client), bukan di server/R2.
  async function handlePickFile(e) {
    const file = e.target.files?.[0]
    if (!file) return

    setImagePreview(URL.createObjectURL(file))
    setImageFile(file)
    setCompressInfo(null)
    setCompressing(true)
    try {
      const compressed = await compressImage(file, { maxDimension: 1280 })
      setImageFile(compressed)
      if (compressed !== file) {
        setCompressInfo({ originalBytes: file.size, compressedBytes: compressed.size })
      }
    } finally {
      setCompressing(false)
    }
  }

  // Upload gambar ke R2 lewat presigned URL dari Edge Function `product-image-upload`.
  // File TIDAK pernah lewat server kita — browser PUT langsung ke R2.
  async function uploadImageIfNeeded() {
    if (!imageFile) return form.gambar_url || null

    setUploading(true)
    try {
      const { data, error } = await supabase.functions.invoke('product-image-upload', {
        body: {
          filename: imageFile.name,
          content_type: imageFile.type,
          folder: 'products',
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

  function parseFlavors(text) {
    return text
      .split(',')
      .map((f) => f.trim())
      .filter(Boolean)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitting(true)
    setStatus('Menyimpan...')

    try {
      const gambar_url = await uploadImageIfNeeded()

      const payload = {
        nama: form.nama.trim(),
        deskripsi: form.deskripsi.trim() || null,
        harga: Number(form.harga),
        kategori: form.kategori,
        flavors: parseFlavors(form.flavors),
        gambar_url,
        aktif: form.aktif,
      }

      if (!payload.nama || !(payload.harga >= 0)) {
        throw new Error('Nama dan harga produk wajib diisi dengan benar.')
      }

      const query = isEditing
        ? supabase.from('products').update(payload).eq('id', form.id)
        : supabase.from('products').insert(payload)

      const { error } = await query
      if (error) throw new Error(error.message)

      setStatus(isEditing ? 'Produk berhasil diupdate.' : 'Produk berhasil ditambahkan.')
      resetForm()
      loadProducts()
    } catch (err) {
      setStatus(`Gagal: ${err.message}`)
    } finally {
      setSubmitting(false)
    }
  }

  function handleEdit(product) {
    setForm({
      id: product.id,
      nama: product.nama,
      deskripsi: product.deskripsi || '',
      harga: String(product.harga),
      kategori: product.kategori,
      flavors: (product.flavors || []).join(', '),
      gambar_url: product.gambar_url || '',
      aktif: product.aktif,
    })
    setImageFile(null)
    setImagePreview(product.gambar_url || '')
    setCompressInfo(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleToggleAktif(product) {
    const { error } = await supabase
      .from('products')
      .update({ aktif: !product.aktif })
      .eq('id', product.id)
    if (error) {
      alert(`Gagal mengubah status: ${error.message}`)
      return
    }
    loadProducts()
  }

  async function handleDelete(product) {
    if (!confirm(`Yakin hapus produk "${product.nama}"? Aksi ini tidak bisa dibatalkan.`)) return
    const { error } = await supabase.from('products').delete().eq('id', product.id)
    if (error) {
      alert(`Gagal menghapus: ${error.message}`)
      return
    }
    if (form.id === product.id) resetForm()
    loadProducts()
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <span className="stat-icon p-2">{IconBox}</span>
        <div>
          <h1 className="font-display text-2xl text-ink-900 leading-tight">Manajemen Produk</h1>
          <p className="text-ink-600 text-sm">{products.length} produk terdaftar</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="surface-card rounded-2xl p-5 md:p-6 mb-6 space-y-3.5 animate-fade-up">
        <h2 className="font-display text-lg text-ink-900">
          {isEditing ? 'Edit Produk' : 'Tambah Produk Baru'}
        </h2>

        <input
          required placeholder="Nama produk (mis. Ayam Goreng Paha Atas)"
          value={form.nama}
          onChange={(e) => setForm({ ...form, nama: e.target.value })}
          className="field-input"
        />

        <textarea
          placeholder="Deskripsi (opsional)"
          value={form.deskripsi}
          onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
          rows={2}
          className="field-input resize-none"
        />

        <div className="grid grid-cols-2 gap-3">
          <input
            required type="number" min="0" step="500" placeholder="Harga (Rp)"
            value={form.harga}
            onChange={(e) => setForm({ ...form, harga: e.target.value })}
            className="field-input"
          />
          <select
            value={form.kategori}
            onChange={(e) => setForm({ ...form, kategori: e.target.value })}
            className="field-input"
          >
            {KATEGORI_OPTIONS.map((k) => (
              <option key={k} value={k}>{k}</option>
            ))}
          </select>
        </div>

        <input
          placeholder="Opsi rasa, pisah dengan koma (mis. Original, Pedas)"
          value={form.flavors}
          onChange={(e) => setForm({ ...form, flavors: e.target.value })}
          className="field-input"
        />

        <div>
          <label className="block text-sm font-medium text-ink-900 mb-1.5">Gambar produk</label>
          <label className="dropzone flex items-center gap-4 p-4 cursor-pointer">
            {imagePreview ? (
              <img
                src={imagePreview} alt="Preview"
                className="h-16 w-16 object-cover rounded-lg border border-ink-900/10 shrink-0"
              />
            ) : (
              <span className="h-16 w-16 rounded-lg bg-white/70 flex items-center justify-center text-ink-600 shrink-0">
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

        <label className="flex items-center gap-2 text-sm text-ink-900 pt-1">
          <input
            type="checkbox" checked={form.aktif}
            onChange={(e) => setForm({ ...form, aktif: e.target.checked })}
            className="accent-brand-red-500 w-4 h-4"
          />
          Aktif (tampil di halaman publik)
        </label>

        <div className="flex items-center gap-3 pt-1">
          <button type="submit" disabled={submitting || uploading || compressing} className="btn-brand">
            {(uploading || submitting || compressing) && (
              <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin-slow" />
            )}
            {compressing ? 'Mengompres gambar...' : uploading ? 'Mengupload gambar...' : submitting ? 'Menyimpan...' : isEditing ? 'Update Produk' : 'Tambah Produk'}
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
              <th className="p-3 text-sm text-ink-600"></th>
              <th className="p-3 text-sm text-ink-600">Nama</th>
              <th className="p-3 text-sm text-ink-600">Kategori</th>
              <th className="p-3 text-sm text-ink-600">Harga</th>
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
            {!loading && products.map((p) => (
              <tr key={p.id} className="data-row border-b border-ink-900/5 last:border-0">
                <td className="p-3">
                  {p.gambar_url ? (
                    <img src={p.gambar_url} alt={p.nama} className="h-10 w-10 object-cover rounded-md" />
                  ) : (
                    <div className="h-10 w-10 rounded-md bg-ink-900/10" />
                  )}
                </td>
                <td className="p-3">
                  <div className="font-medium text-ink-900">{p.nama}</div>
                  <div className="text-xs text-ink-600">{(p.flavors || []).join(' / ')}</div>
                </td>
                <td className="p-3 text-sm">{p.kategori}</td>
                <td className="p-3 text-sm font-medium text-brand-red-600">{formatRupiah(p.harga)}</td>
                <td className="p-3">
                  <button
                    onClick={() => handleToggleAktif(p)}
                    className={`badge-status ${p.aktif ? 'badge-status--on' : 'badge-status--off'}`}
                  >
                    {p.aktif ? 'Aktif' : 'Nonaktif'}
                  </button>
                </td>
                <td className="p-3 whitespace-nowrap">
                  <button onClick={() => handleEdit(p)} className="inline-flex items-center gap-1 text-ink-900 text-sm hover:text-brand-red-600 transition-colors mr-3">
                    {IconEdit} Edit
                  </button>
                  <button onClick={() => handleDelete(p)} className="inline-flex items-center gap-1 text-brand-red-600 text-sm hover:text-brand-red-700 transition-colors">
                    {IconTrash} Hapus
                  </button>
                </td>
              </tr>
            ))}
            {!loading && products.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-ink-600 text-sm">
                  Belum ada produk.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="md:hidden space-y-3">
        {loading && <p className="text-center text-ink-600 text-sm py-4">Memuat...</p>}
        {!loading && products.map((p) => (
          <div key={p.id} className="surface-card rounded-2xl p-4 flex gap-3 animate-fade-up">
            {p.gambar_url ? (
              <img src={p.gambar_url} alt={p.nama} className="h-16 w-16 object-cover rounded-lg shrink-0" />
            ) : (
              <div className="h-16 w-16 rounded-lg bg-ink-900/10 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium text-ink-900 truncate">{p.nama}</p>
                <button
                  onClick={() => handleToggleAktif(p)}
                  className={`badge-status shrink-0 ${p.aktif ? 'badge-status--on' : 'badge-status--off'}`}
                >
                  {p.aktif ? 'Aktif' : 'Nonaktif'}
                </button>
              </div>
              <p className="text-xs text-ink-600">{p.kategori} · {(p.flavors || []).join(' / ')}</p>
              <p className="text-sm font-medium text-brand-red-600 mt-1">{formatRupiah(p.harga)}</p>
              <div className="flex items-center gap-4 mt-2">
                <button onClick={() => handleEdit(p)} className="inline-flex items-center gap-1 text-ink-900 text-sm">
                  {IconEdit} Edit
                </button>
                <button onClick={() => handleDelete(p)} className="inline-flex items-center gap-1 text-brand-red-600 text-sm">
                  {IconTrash} Hapus
                </button>
              </div>
            </div>
          </div>
        ))}
        {!loading && products.length === 0 && (
          <p className="text-center text-ink-600 text-sm py-4">Belum ada produk.</p>
        )}
      </div>
    </div>
  )
}
