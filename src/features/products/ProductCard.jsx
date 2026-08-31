import { useState } from 'react'

function formatRupiah(value) {
  return Number(value).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

// stockEditable & onStockChange (Modul 17): dipakai HANYA di /kasir supaya
// kasir bisa ubah angka stok langsung dari kartu produk, tanpa pindah ke
// /admin. Di halaman publik (ProductSection), 2 prop ini sengaja tidak
// dikirim -- badge stok tetap tampil (read-only) & tombol tambah otomatis
// disabled kalau stok habis (permintaan owner: produk TETAP tampil, cuma
// tidak bisa dimasukkan ke keranjang).
export default function ProductCard({ product, onAdd, justAdded, stockEditable = false, onStockChange }) {
  const flavors = product.flavors && product.flavors.length ? product.flavors : ['Original']
  const [rasa, setRasa] = useState(flavors[0])
  const [savingStock, setSavingStock] = useState(false)
  const [stockDraft, setStockDraft] = useState(String(product.stock ?? 0))
  const [editingStock, setEditingStock] = useState(false)

  const stock = Number(product.stock ?? 0)
  const habis = stock <= 0

  async function commitStock() {
    const parsed = Number.parseInt(stockDraft, 10)
    const nextStock = Number.isFinite(parsed) && parsed >= 0 ? parsed : stock
    setEditingStock(false)
    if (nextStock === stock) return
    setSavingStock(true)
    try {
      await onStockChange?.(product.id, nextStock)
    } catch {
      // Gagal simpan -- balikin draft ke angka terakhir yang benar dari
      // server (product.stock); realtime (Modul 17) akan sinkronkan lagi
      // begitu ada perubahan lain kalau memang sempat kepental.
      setStockDraft(String(stock))
    } finally {
      setSavingStock(false)
    }
  }

  return (
    <div className="group surface-card flex flex-col gap-2 rounded-2xl p-3 transition-transform duration-200 hover:-translate-y-1 hover:shadow-lg">
      <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-ink-900/10">
        {product.gambar_url ? (
          <img
            src={product.gambar_url}
            alt={product.nama}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-ink-600">
            Tanpa gambar
          </div>
        )}
        {product.kategori && (
          <span className="absolute left-2 top-2 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-red-600 shadow-sm">
            {product.kategori}
          </span>
        )}
        {habis && (
          <span className="absolute right-2 top-2 rounded-full bg-ink-900/85 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white shadow-sm">
            Stok Habis
          </span>
        )}
      </div>

      <div className="flex-1">
        <p className="font-display text-sm leading-tight text-ink-900 sm:text-base">{product.nama}</p>
        <p className="text-sm font-semibold text-brand-red-600">{formatRupiah(product.harga)}</p>

        {!stockEditable && (
          <p className={`text-[11px] font-medium ${habis ? 'text-brand-red-600' : 'text-ink-600'}`}>
            {habis ? 'Stok habis' : `Sisa stok: ${stock}`}
          </p>
        )}

        {stockEditable && (
          <div className="mt-1 flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-ink-600">Stok:</span>
            {editingStock ? (
              <input
                type="number"
                min="0"
                autoFocus
                value={stockDraft}
                onChange={(e) => setStockDraft(e.target.value)}
                onBlur={commitStock}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                  if (e.key === 'Escape') {
                    setStockDraft(String(stock))
                    setEditingStock(false)
                  }
                }}
                className="w-16 rounded-md border border-ink-900/15 bg-white px-1.5 py-0.5 text-xs outline-none focus:border-brand-red-400"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setStockDraft(String(stock))
                  setEditingStock(true)
                }}
                disabled={savingStock}
                className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                  habis ? 'bg-brand-red-50 text-brand-red-600' : 'bg-ink-900/5 text-ink-900'
                }`}
              >
                {savingStock ? 'Menyimpan...' : stock}
              </button>
            )}
          </div>
        )}
      </div>

      {flavors.length > 1 ? (
        <select
          value={rasa}
          onChange={(e) => setRasa(e.target.value)}
          className="w-full rounded-lg border border-ink-900/10 bg-white/80 px-2 py-1.5 text-xs outline-none transition-colors focus:border-brand-red-400"
        >
          {flavors.map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
        </select>
      ) : (
        <p className="px-1 text-xs text-ink-600">{flavors[0]}</p>
      )}

      <button
        onClick={() => onAdd(product, rasa)}
        disabled={habis}
        className={`relative w-full overflow-hidden rounded-lg py-2 text-sm font-medium text-white transition-all duration-200 active:scale-95 ${
          habis
            ? 'cursor-not-allowed bg-ink-900/25'
            : justAdded
              ? 'bg-emerald-500'
              : 'bg-gradient-brand hover:brightness-110'
        }`}
      >
        {habis ? 'Stok Habis' : justAdded ? '✓ Ditambahkan' : '+ Tambah ke Keranjang'}
      </button>
    </div>
  )
}
