// Load Midtrans Snap.js dinamis (bukan taruh <script> statis di index.html)
// supaya URL sandbox-vs-production bisa diatur dari env var Vite tanpa perlu
// build-time templating khusus, dan supaya script ini cuma di-load pas
// benar-benar dibutuhkan (halaman /checkout), bukan di semua halaman.
const SNAP_SANDBOX_URL = 'https://app.sandbox.midtrans.com/snap/snap.js'
const SNAP_PRODUCTION_URL = 'https://app.midtrans.com/snap/snap.js'

let loadingPromise = null

export function loadSnapJs() {
  if (window.snap) return Promise.resolve(window.snap)
  if (loadingPromise) return loadingPromise

  const clientKey = import.meta.env.VITE_MIDTRANS_CLIENT_KEY
  const isProduction = import.meta.env.VITE_MIDTRANS_IS_PRODUCTION === 'true'

  loadingPromise = new Promise((resolve, reject) => {
    if (!clientKey) {
      reject(new Error('VITE_MIDTRANS_CLIENT_KEY belum diset di .env'))
      return
    }
    const script = document.createElement('script')
    script.src = isProduction ? SNAP_PRODUCTION_URL : SNAP_SANDBOX_URL
    script.setAttribute('data-client-key', clientKey)
    script.onload = () => resolve(window.snap)
    script.onerror = () => reject(new Error('Gagal memuat Midtrans Snap.js'))
    document.head.appendChild(script)
  })

  return loadingPromise
}
