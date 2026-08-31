import { useMemo, useState } from 'react'
import ProductCard from '../../features/products/ProductCard'

export default function ProductSection({ products, loading, onAdd, justAddedKey }) {
  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.kategori).filter(Boolean))
    return ['Semua', ...Array.from(set)]
  }, [products])

  const [active, setActive] = useState('Semua')

  const filtered = active === 'Semua'
    ? products
    : products.filter((p) => p.kategori === active)

  return (
    <section id="menu" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
      <div className="mb-8 flex flex-col gap-1 text-center sm:mb-10">
        <span className="mx-auto inline-block rounded-full bg-brand-yellow-400/30 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white/90">
          Menu Kami
        </span>
        <h2 className="font-display text-2xl text-white sm:text-3xl">Pilih Ayam Favoritmu</h2>
        <p className="text-sm text-white/75">Tinggal pilih, tambahkan ke keranjang, lalu checkout.</p>
      </div>

      {categories.length > 2 && (
        <div className="mb-6 flex flex-wrap justify-center gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActive(cat)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-all duration-200 ${
                active === cat
                  ? 'bg-white text-brand-red-600 shadow-sm'
                  : 'bg-white/15 text-white/85 hover:bg-white/25'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {loading && (
          <p className="col-span-full text-center text-white/80">Memuat produk...</p>
        )}

        {!loading && filtered.length === 0 && (
          <p className="col-span-full text-center text-white/80">Belum ada produk yang tersedia saat ini.</p>
        )}

        {!loading && filtered.map((p) => (
          <ProductCard
            key={p.id}
            product={p}
            onAdd={onAdd}
            justAdded={justAddedKey?.startsWith(`${p.id}::`)}
          />
        ))}
      </div>
    </section>
  )
}
