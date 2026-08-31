import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { logout } from '../../features/auth/authApi'
import { useAuth } from '../../hooks/useAuth'
import { useCart } from '../../features/cart/useCart'
import { useBroadcastCart, useSendBroadcast, usePaymentEvents } from '../../hooks/useRealtimeCart'
import { REALTIME_EVENTS } from '../../lib/realtime'
import { fetchActiveProducts } from '../../features/products/productsApi'
import { updateProductStock } from '../../features/products/stockApi'
import { useProductsStockRealtime } from '../../hooks/useProductsStockRealtime'
import { cancelPendingPayment, fetchOrderStatus } from '../../features/cart/checkoutApi'
import { savePendingPayment, loadPendingPayment, clearPendingPayment } from '../../features/cart/pendingPaymentStorage'
import ProductCard from '../../features/products/ProductCard'
import CartPanel from '../../features/cart/CartPanel'
import PaymentModal from '../../features/cart/PaymentModal'
import ScanQrModal from '../../features/orders/ScanQrModal'

const KATEGORI_ALL = 'Semua'

function formatRupiah(value) {
  return Number(value || 0).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

// Ikon inline — pola yang sama dengan components/admin/AdminPage.jsx,
// dipakai secukupnya (jumlahnya sedikit di topbar) supaya tetap ringan.
const ICONS = {
  display: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <rect x="2.5" y="4" width="19" height="13" rx="2" /><path d="M8 21h8M12 17v4" />
    </svg>
  ),
  scan: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M4 8V5a1 1 0 0 1 1-1h3M20 8V5a1 1 0 0 0-1-1h-3M4 16v3a1 1 0 0 0 1 1h3M20 16v3a1 1 0 0 1-1 1h-3" />
      <path d="M7 12h10" />
    </svg>
  ),
  logout: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" />
    </svg>
  ),
  orders: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M6 2h9l3 3v17H6z" /><path d="M15 2v3h3" /><path d="M9 12h6M9 16h6" />
    </svg>
  ),
  cart: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <circle cx="9" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" />
      <path d="M2.5 3h2l2.3 11.4a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 2-1.6L21 7.5H6" />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  ),
}

export default function KasirDashboard() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const cart = useCart()

  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [kategoriFilter, setKategoriFilter] = useState(KATEGORI_ALL)
  const [mobileCartOpen, setMobileCartOpen] = useState(false)

  // Snapshot ringkas yang dikirim ke Customer Display (Modul 6) — sengaja
  // hanya field yang perlu ditampilkan, bukan seluruh objek cart internal.
  const cartSnapshot = useMemo(
    () => ({
      items: cart.items.map((it) => ({
        key: it.key, nama: it.nama, rasa: it.rasa, harga_satuan: it.harga_satuan, qty: it.qty,
      })),
      voucher: cart.voucher,
      subtotal: cart.subtotal,
      diskon: cart.diskon,
      total: cart.total,
    }),
    [cart.items, cart.voucher, cart.subtotal, cart.diskon, cart.total]
  )
  useBroadcastCart(cartSnapshot)

  const sendBroadcast = useSendBroadcast()
  const [showPayment, setShowPayment] = useState(false)
  const [showScanQr, setShowScanQr] = useState(false)
  const [paymentBanner, setPaymentBanner] = useState('')

  // Transaksi QRIS yang masih menunggu (kalau ada) -- { orderId, total,
  // expiresAt } | null. Dipakai buat memulihkan PaymentModal langsung ke
  // step 'waiting_qris' begitu kasir reload/hard reload halaman (permintaan
  // owner: popup itu TIDAK BOLEH hilang begitu saja sampai pembayaran
  // sukses/kadaluarsa, atau dibatalkan manual). State React biasa hilang
  // total saat reload, jadi "diingat" lewat localStorage
  // (pendingPaymentStorage.js), lalu status sebenarnya diverifikasi ulang
  // ke server (lihat effect restore di bawah).
  const [pendingPayment, setPendingPayment] = useState(null)

  // Timer kadaluarsa QRIS (15 menit, permintaan owner) hidup di level
  // Dashboard -- BUKAN di dalam PaymentModal -- karena kasir bisa menutup
  // modal itu ("transaksi tetap berjalan di background") sementara
  // /display masih menampilkan QR yang menunggu dibayar. Timer di sini
  // tetap jalan walau modal sudah ditutup/unmount, supaya /display pasti
  // dapat sinyal qr_expired begitu waktunya habis.
  const qrExpiryTimerRef = useRef(null)

  function clearQrExpiryTimer() {
    if (qrExpiryTimerRef.current) {
      clearTimeout(qrExpiryTimerRef.current)
      qrExpiryTimerRef.current = null
    }
  }

  // Dipisah dari handleBroadcastQr supaya bisa dipanggil ulang saat
  // memulihkan transaksi QRIS setelah reload (delay dihitung dari
  // `expiresAt` yang sudah tersimpan, BUKAN mulai dari 15 menit lagi).
  // Kalau delay-nya 0 (sudah lewat waktu selagi tab ditutup/reload),
  // timeout ini langsung jalan di tick berikutnya -- otomatis menangani
  // kasus "kadaluarsa selagi kasir tidak ada di halaman" tanpa kode
  // tambahan.
  function scheduleQrExpiry({ order_id, expires_at }) {
    clearQrExpiryTimer()
    const delay = Math.max(0, expires_at - Date.now())
    qrExpiryTimerRef.current = setTimeout(() => {
      qrExpiryTimerRef.current = null
      sendBroadcast(REALTIME_EVENTS.QR_EXPIRED, { order_id })
      clearPendingPayment()
      setPendingPayment(null)
      setPaymentBanner('QRIS kadaluarsa (15 menit). Transaksi dibatalkan otomatis, silakan ulangi pembayaran.')
      setTimeout(() => setPaymentBanner(''), 5000)
    }, delay)
  }

  // Reset cart HANYA setelah dapat konfirmasi dari webhook Midtrans (event
  // payment_success), bukan menebak dari respons checkout. Ini juga yang
  // membuat kedua layar (kasir & display) reset otomatis pada saat bersamaan
  // sesuai flow di ARCHITECTURE.md §4.1 langkah 6.
  usePaymentEvents({
    onPaymentSuccess: () => {
      clearQrExpiryTimer()
      clearPendingPayment()
      setPendingPayment(null)
      cart.clearCart()
      setShowPayment(false)
      setPaymentBanner('Pembayaran QRIS terkonfirmasi. Transaksi tersimpan.')
      setTimeout(() => setPaymentBanner(''), 4000)
    },
  })

  // Bersihkan timer kalau kasir pindah halaman/logout di tengah transaksi
  // QRIS yang masih menunggu -- cegah memory leak & broadcast nyasar
  // setelah komponen sudah unmount.
  useEffect(() => clearQrExpiryTimer, [])

  // Pulihkan popup pembayaran QRIS begitu halaman /kasir dibuka/reload --
  // dijalankan sekali saat mount. Localstorage cuma dipakai supaya popup
  // langsung tampil tanpa "amnesia" (optimistic), status SEBENARNYA tetap
  // diverifikasi ulang ke server (AGENTS.md §4 -- status pembayaran tidak
  // pernah dipercaya dari cache/client) sebelum dianggap final.
  useEffect(() => {
    const saved = loadPendingPayment()
    if (!saved) return

    setPendingPayment(saved)
    setShowPayment(true)

    fetchOrderStatus(saved.orderId)
      .then((order) => {
        if (!order || order.status === 'cancelled') {
          clearPendingPayment()
          setPendingPayment(null)
          setShowPayment(false)
          setPaymentBanner('Transaksi QRIS sebelumnya sudah dibatalkan/kadaluarsa.')
          setTimeout(() => setPaymentBanner(''), 4000)
          return
        }
        if (order.status === 'paid' || order.status === 'completed') {
          clearQrExpiryTimer()
          clearPendingPayment()
          setPendingPayment(null)
          setShowPayment(false)
          cart.clearCart()
          setPaymentBanner('Pembayaran QRIS sudah terkonfirmasi (sempat reload). Transaksi tersimpan.')
          setTimeout(() => setPaymentBanner(''), 4000)
          return
        }
        // Masih 'pending' -> lanjut tunggu, jadwalkan ulang timer 15 menit
        // dari expiresAt yang sudah tersimpan (bukan mulai dari awal lagi).
        scheduleQrExpiry({ order_id: saved.orderId, expires_at: saved.expiresAt })
      })
      .catch((err) => {
        console.error('Gagal verifikasi status transaksi QRIS setelah reload:', err)
        // Tetap tampilkan popup menunggu -- kasir masih bisa "Batalkan
        // Pembayaran" manual kalau ternyata perlu, jaringan yang sempat
        // gagal tidak boleh membuat popup ini hilang diam-diam.
        scheduleQrExpiry({ order_id: saved.orderId, expires_at: saved.expiresAt })
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Dipanggil dari PaymentModal begitu QRIS berhasil di-generate. Selain
  // meneruskan QR ke /display (perilaku lama), sekarang juga menyalakan
  // timer 15 menit: kalau habis SEBELUM payment_success masuk, broadcast
  // qr_expired ke /display supaya QR-nya hilang otomatis, dan kasir wajib
  // ulang transaksi dari awal (cart tidak direset -- item masih ada,
  // tinggal klik "Bayar" lagi untuk bikin transaksi QRIS baru). Info
  // transaksi ini juga disimpan ke localStorage (pendingPaymentStorage.js)
  // supaya popup PaymentModal bisa dipulihkan kalau kasir reload halaman.
  function handleBroadcastQr(payload) {
    sendBroadcast(REALTIME_EVENTS.QR_READY, payload)

    const expiresAt = payload.expires_at || Date.now() + 15 * 60 * 1000
    const pending = { orderId: payload.order_id, total: payload.total, expiresAt }
    setPendingPayment(pending)
    savePendingPayment(pending)

    scheduleQrExpiry({ order_id: payload.order_id, expires_at: expiresAt })
  }

  // Tombol "Batalkan Pembayaran" di PaymentModal (step 'waiting_qris').
  // Beda dari kadaluarsa otomatis (15 menit) -- ini aksi sengaja kasir
  // (mis. customer batal bayar). `cancelPendingPayment` di server atomic
  // (cuma berhasil kalau order masih 'pending'), jadi kalau ternyata
  // pembayaran baru saja sukses di detik yang sama, pembatalan ini akan
  // gagal dan popup TETAP menunggu -- event payment_success dari webhook
  // yang akan menutupnya secara normal (uang tidak pernah dipercaya/diubah
  // sepihak dari asumsi client, AGENTS.md §4).
  //
  // Cart ikut dikosongkan di sini (beda dari kadaluarsa otomatis yang
  // sengaja mempertahankan cart supaya kasir tinggal klik "Bayar" lagi) --
  // "Batalkan Pembayaran" berarti transaksi ini benar-benar batal, jadi
  // kasir & display harus balik ke kondisi kosong yang sama-sama konsisten,
  // bukan kasir kelihatan kosong sementara display masih nampilin sisa item
  // lama.
  async function handleCancelPayment(orderId) {
    await cancelPendingPayment(orderId)
    clearQrExpiryTimer()
    sendBroadcast(REALTIME_EVENTS.PAYMENT_CANCELLED, { order_id: orderId })
    clearPendingPayment()
    setPendingPayment(null)
    setShowPayment(false)
    cart.clearCart()
    setPaymentBanner('Pembayaran QRIS dibatalkan.')
    setTimeout(() => setPaymentBanner(''), 4000)
  }

  useEffect(() => {
    let mounted = true
    fetchActiveProducts()
      .then((data) => {
        if (mounted) setProducts(data)
      })
      .catch((err) => {
        if (mounted) setLoadError(err.message)
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  // Modul 17 (stok produk, permintaan owner): dengar perubahan tabel
  // products langsung dari DB -- menangkap DUA sumber perubahan sekaligus
  // tanpa perlu dibedakan di sini: (1) kasir lain ubah stok manual dari
  // device berbeda, (2) stok otomatis berkurang lewat kasir-checkout/
  // public-checkout saat ada transaksi baru. Grid produk kasir jadi selalu
  // menampilkan stok terkini tanpa reload.
  useProductsStockRealtime(({ new: updated }) => {
    if (!updated) return
    setProducts((prev) =>
      prev.map((p) => (p.id === updated.id ? { ...p, stock: updated.stock, aktif: updated.aktif } : p))
    )
  })

  // Update optimistik dulu di state lokal (biar terasa instan buat kasir
  // yang ubah), lalu kirim ke server lewat RPC update_product_stock
  // (Modul 17). Kalau gagal, biarkan ProductCard sendiri yang balikin
  // draft-nya (lihat catch di ProductCard.jsx) -- realtime di atas akan
  // menyinkronkan ulang begitu ada event products berikutnya.
  async function handleStockChange(productId, nextStock) {
    setProducts((prev) => prev.map((p) => (p.id === productId ? { ...p, stock: nextStock } : p)))
    await updateProductStock(productId, nextStock)
  }

  async function handleLogout() {
    await logout()
    navigate('/kasir/login')
  }

  // Checkout cash langsung selesai di dalam PaymentModal (Edge Function
  // kasir-checkout menandai order 'paid' seketika karena uang sudah diterima
  // fisik oleh kasir). QRIS menunggu event payment_success di atas.
  function handleCashDone() {
    cart.clearCart()
    setShowPayment(false)
    setMobileCartOpen(false)
    setPaymentBanner('Pembayaran cash tersimpan.')
    setTimeout(() => setPaymentBanner(''), 4000)
  }

  // Dipakai untuk step 'choose'/'expired' di PaymentModal (satu-satunya step
  // yang masih punya tombol tutup biasa -- 'waiting_qris' sengaja tidak
  // punya, lihat PaymentModal.jsx). Ikut membersihkan sisa state/localStorage
  // transaksi QRIS kalau ada, jaga-jaga popup ditutup persis di jendela waktu
  // kadaluarsa, supaya popup berikutnya tidak salah pulih ke 'waiting_qris'
  // dengan data basi.
  function handleCloseModal() {
    setShowPayment(false)
    clearQrExpiryTimer()
    clearPendingPayment()
    setPendingPayment(null)
  }

  const kategoriOptions = [KATEGORI_ALL, ...new Set(products.map((p) => p.kategori))]
  const visibleProducts =
    kategoriFilter === KATEGORI_ALL ? products : products.filter((p) => p.kategori === kategoriFilter)
  const totalQty = cart.items.reduce((sum, it) => sum + it.qty, 0)

  return (
    <div className="min-h-screen flex flex-col">
      {/* Topbar — sticky, glass-nav, konsisten dengan navbar publik & topbar admin */}
      <header className="sticky top-0 z-30 glass-nav">
        <div className="flex items-center justify-between gap-3 px-4 py-3 md:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-brand flex items-center justify-center shadow-md shadow-black/20 shrink-0">
              <span className="font-display text-white text-base">🍗</span>
            </div>
            <div className="min-w-0">
              <p className="font-display text-white text-sm leading-tight truncate">AyamKu Kasir</p>
              <p className="text-xs text-white/65 truncate">
                {profile?.full_name} · <span className="capitalize">{profile?.role}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => window.open('/display', '_blank', 'noopener')}
              className="hidden sm:flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-white/88 hover:bg-white/12 transition-colors"
              title="Buka Customer Display"
            >
              {ICONS.display}
              <span className="hidden md:inline">Display</span>
            </button>
            <button
              onClick={() => window.open('/display', '_blank', 'noopener')}
              className="sm:hidden w-9 h-9 rounded-lg flex items-center justify-center text-white/85 hover:bg-white/10 transition-colors"
              aria-label="Buka Customer Display"
            >
              {ICONS.display}
            </button>

            <button
              onClick={() => setShowScanQr(true)}
              className="hidden sm:flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-white/88 hover:bg-white/12 transition-colors"
              title="Scan QR Pickup"
            >
              {ICONS.scan}
              <span className="hidden md:inline">Scan QR</span>
            </button>
            <button
              onClick={() => setShowScanQr(true)}
              className="sm:hidden w-9 h-9 rounded-lg flex items-center justify-center text-white/85 hover:bg-white/10 transition-colors"
              aria-label="Scan QR Pickup"
            >
              {ICONS.scan}
            </button>

            <button
              onClick={() => navigate('/kasir/pesanan-online')}
              className="hidden sm:flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-white/88 hover:bg-white/12 transition-colors"
              title="Pesanan Online"
            >
              {ICONS.orders}
              <span className="hidden md:inline">Pesanan Online</span>
            </button>
            <button
              onClick={() => navigate('/kasir/pesanan-online')}
              className="sm:hidden w-9 h-9 rounded-lg flex items-center justify-center text-white/85 hover:bg-white/10 transition-colors"
              aria-label="Pesanan Online"
            >
              {ICONS.orders}
            </button>

            <button
              onClick={handleLogout}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-white/85 hover:bg-white/10 hover:text-white transition-colors"
              aria-label="Keluar"
              title="Keluar"
            >
              {ICONS.logout}
            </button>
          </div>
        </div>
      </header>

      {paymentBanner && (
        <div className="mx-4 mt-4 md:mx-6">
          <div className="glass-light rounded-2xl px-4 py-2.5 text-sm text-ink-900 flex items-center gap-2 animate-fade-up">
            <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
              {ICONS.check}
            </span>
            {paymentBanner}
          </div>
        </div>
      )}

      <div className="flex-1 p-4 pb-28 md:p-6 lg:pb-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:items-start">
          <div className="lg:col-span-2 flex flex-col min-h-0">
            <div className="flex gap-2 mb-3 overflow-x-auto pb-1 -mx-1 px-1">
              {kategoriOptions.map((k) => (
                <button
                  key={k}
                  onClick={() => setKategoriFilter(k)}
                  className={`shrink-0 text-sm rounded-full px-3.5 py-1.5 transition-all duration-150 ${
                    kategoriFilter === k
                      ? 'bg-brand-yellow-400 text-ink-900 font-semibold shadow-md shadow-black/10'
                      : 'glass-light text-ink-900 hover:bg-white/85'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>

            {loading && (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="surface-card rounded-2xl p-3 animate-pulse">
                    <div className="aspect-square rounded-xl bg-ink-900/10 mb-2" />
                    <div className="h-3 w-3/4 bg-ink-900/10 rounded mb-1.5" />
                    <div className="h-3 w-1/2 bg-ink-900/10 rounded" />
                  </div>
                ))}
              </div>
            )}
            {loadError && (
              <p className="glass-light rounded-xl p-3 text-sm text-brand-red-600">
                Gagal memuat produk: {loadError}
              </p>
            )}
            {!loading && !loadError && visibleProducts.length === 0 && (
              <p className="text-white/80 text-sm text-center py-10">Belum ada produk aktif.</p>
            )}

            {!loading && (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {visibleProducts.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    onAdd={cart.addItem}
                    stockEditable
                    onStockChange={handleStockChange}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Cart — panel statis & sticky di layar besar */}
          <div className="hidden lg:block lg:col-span-1 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)]">
            <CartPanel cart={cart} onCheckout={() => setShowPayment(true)} />
          </div>
        </div>
      </div>

      {/* Ringkasan cart mengambang — khusus mobile/tablet kecil */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 p-3 pointer-events-none">
        <button
          onClick={() => setMobileCartOpen(true)}
          disabled={cart.items.length === 0}
          className="pointer-events-auto glass-nav w-full rounded-2xl px-4 py-3 flex items-center justify-between text-white shadow-xl disabled:opacity-60 disabled:pointer-events-none transition-opacity"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <span className="relative">
              {ICONS.cart}
              {totalQty > 0 && (
                <span className="absolute -top-2 -right-2 bg-brand-yellow-400 text-ink-900 text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                  {totalQty}
                </span>
              )}
            </span>
            {totalQty > 0 ? `${totalQty} item` : 'Keranjang kosong'}
          </span>
          <span className="font-display text-base">{formatRupiah(cart.total)}</span>
          <span className="text-xs underline underline-offset-2">Lihat</span>
        </button>
      </div>

      {/* Bottom-sheet cart — mobile/tablet kecil */}
      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div
            onClick={() => setMobileCartOpen(false)}
            className="absolute inset-0 bg-ink-900/40 backdrop-blur-sm animate-fade-in"
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[88vh] animate-slide-up">
            <CartPanel
              cart={cart}
              onCheckout={() => setShowPayment(true)}
              onClose={() => setMobileCartOpen(false)}
            />
          </div>
        </div>
      )}

      {showPayment && (
        <PaymentModal
          cart={cart}
          onBroadcastQr={handleBroadcastQr}
          onDone={handleCashDone}
          onClose={handleCloseModal}
          onCancelPayment={handleCancelPayment}
          initialWaiting={pendingPayment}
        />
      )}

      {showScanQr && <ScanQrModal onClose={() => setShowScanQr(false)} broadcast={sendBroadcast} />}
    </div>
  )
}
