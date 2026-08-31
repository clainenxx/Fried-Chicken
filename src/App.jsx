import { BrowserRouter, Routes, Route } from 'react-router-dom'
import RequireRole from './components/RequireRole'

// Public
import Home from './pages/public/Home'
import Cart from './pages/public/Cart'
import Checkout from './pages/public/Checkout'
import OrderQr from './pages/public/OrderQr'

// Kasir
import KasirLogin from './pages/kasir/Login'
import KasirDashboard from './pages/kasir/Dashboard'
import CustomerDisplay from './pages/kasir/Display'
import PesananOnline from './pages/kasir/PesananOnline'

// Admin
import AdminLogin from './pages/admin/AdminLogin'
import AdminPage from './pages/admin/AdminPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public */}
        <Route path="/" element={<Home />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/order/:orderToken" element={<OrderQr />} />

        {/* Kasir — login terbuka, /kasir satu halaman (keranjang + tombol Scan QR).
            RequireRole otomatis redirect ke /kasir/login kalau belum login. */}
        <Route path="/kasir/login" element={<KasirLogin />} />
        <Route path="/kasir" element={<RequireRole role="kasir"><KasirDashboard /></RequireRole>} />

        {/* Pesanan Online (baru) — history order online untuk kasir: item,
            voucher (kalau pakai), total, kontak customer, & status sudah
            diambil/belum. RequireRole role="kasir" otomatis juga izinkan
            admin (lihat komentar di RequireRole.jsx). */}
        <Route path="/kasir/pesanan-online" element={<RequireRole role="kasir"><PesananOnline /></RequireRole>} />

        {/* Customer Display — sekarang WAJIB login kasir/admin (diubah dari
            desain awal "tanpa login" atas permintaan owner, supaya orang
            luar tidak bisa akses langsung dari URL). Dibuka lewat tombol
            "Buka Customer Display" di /kasir, biasanya di tab/device kedua. */}
        <Route path="/display" element={<RequireRole role="kasir"><CustomerDisplay /></RequireRole>} />

        {/* Admin — login terbuka, /admin satu halaman dengan sidebar tab
            (Dashboard, Produk, Banner, Voucher, Pesanan, Akun Kasir, Setting).
            RequireRole otomatis redirect ke /admin/login kalau belum login. */}
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin" element={<RequireRole role="admin"><AdminPage /></RequireRole>} />
      </Routes>
    </BrowserRouter>
  )
}
