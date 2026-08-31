import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { usePublicCart } from '../../features/cart/usePublicCart'
import { useProductsStockRealtime } from '../../hooks/useProductsStockRealtime'
import Navbar from '../../components/public/Navbar'
import BannerCarousel from '../../components/public/BannerCarousel'
import BusinessInfo from '../../components/public/BusinessInfo'
import ProductSection from '../../components/public/ProductSection'
import AboutUs from '../../components/public/AboutUs'
import Footer from '../../components/public/Footer'
import CartDrawer from '../../components/public/CartDrawer'

// Landing page publik (Modul 4 banner + Modul 3 produk). Cart di sini sudah
// berfungsi penuh (localStorage, lihat usePublicCart) supaya tombol "Tambah
// ke Keranjang" tidak lagi placeholder — alur checkout penuh (voucher,
// bayar via Midtrans) tetap menyusul di Modul 9/10 sesuai ARCHITECTURE.md.
export default function Home() {
  const [products, setProducts] = useState([])
  const [loadingProducts, setLoadingProducts] = useState(true)
  const [banners, setBanners] = useState([])
  const [cartOpen, setCartOpen] = useState(false)

  const cart = usePublicCart()

  useEffect(() => {
    let mounted = true

    async function loadProducts() {
      // RLS (Modul 2): anon hanya bisa lihat produk yang aktif = true.
      const { data, error } = await supabase
        .from('products')
        .select('id, nama, deskripsi, harga, kategori, flavors, gambar_url, stock')
        .eq('aktif', true)
        .order('created_at', { ascending: false })

      if (mounted && !error) setProducts(data || [])
      if (mounted) setLoadingProducts(false)
    }

    async function loadBanners() {
      // RLS (Modul 2): anon hanya bisa lihat banner yang aktif = true.
      const { data, error } = await supabase
        .from('banners')
        .select('id, gambar_url, judul, link, urutan')
        .eq('aktif', true)
        .order('urutan', { ascending: true })

      if (mounted && !error) setBanners(data || [])
    }

    loadProducts()
    loadBanners()
    return () => { mounted = false }
  }, [])

  // Modul 17 (stok produk, permintaan owner): begitu kasir ubah stok (atau
  // stok berkurang otomatis lewat checkout) di DB, tabel `products` masuk
  // publication `supabase_realtime` (migration 0005) -- event UPDATE-nya
  // langsung dipakai di sini untuk update angka stok di state lokal, TANPA
  // reload halaman. Kalau produk berubah jadi nonaktif (aktif=false), RLS
  // publik cuma boleh SELECT yang aktif=true, jadi baris itu dilepas dari
  // list; kalau kembali aktif, di-load ulang sekali (fallback fetch produk
  // itu saja) karena payload realtime tidak menjamin semua kolom terbaru
  // relevan untuk render kartu.
  useProductsStockRealtime(({ new: updated }) => {
    if (!updated) return
    setProducts((prev) => {
      const exists = prev.some((p) => p.id === updated.id)
      if (!exists) return prev // produk baru/di luar filter aktif saat load awal -- tidak perlu ditambah di sini
      if (updated.aktif === false) {
        return prev.filter((p) => p.id !== updated.id)
      }
      return prev.map((p) => (p.id === updated.id ? { ...p, stock: updated.stock } : p))
    })
  })

  return (
    <div className="min-h-screen">
      <Navbar cartCount={cart.totalQty} onCartClick={() => setCartOpen(true)} />

      <BannerCarousel banners={banners} />

      <BusinessInfo />

      <ProductSection
        products={products}
        loading={loadingProducts}
        onAdd={cart.addItem}
        justAddedKey={cart.justAddedKey}
      />

      <AboutUs />

      <Footer />

      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} cart={cart} />
    </div>
  )
}
