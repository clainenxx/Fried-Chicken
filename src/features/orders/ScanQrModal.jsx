import { useEffect, useRef, useState } from 'react'
import QrScanner from 'qr-scanner'
import QrScannerWorkerPath from 'qr-scanner/qr-scanner-worker.min.js?url'
import { verifyPickup } from './ordersApi'

// Pola standar integrasi qr-scanner + Vite -- tanpa ini, worker internal
// library gagal di-resolve setelah build (path relatif berubah).
QrScanner.WORKER_PATH = QrScannerWorkerPath

function formatRupiah(value) {
  return Number(value || 0).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

const ICON_SCAN = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
    <path d="M4 8V5a1 1 0 0 1 1-1h3M20 8V5a1 1 0 0 0-1-1h-3M4 16v3a1 1 0 0 0 1 1h3M20 16v3a1 1 0 0 1-1 1h-3" />
    <path d="M7 12h10" />
  </svg>
)

const ICON_CLOSE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
)

const ICON_CHECK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
    <path d="M20 6 9 17l-5-5" />
  </svg>
)

const ICON_WARN = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
    <path d="M12 9v4M12 17h.01" />
    <path d="M10.29 3.86 1.82 18a1 1 0 0 0 .87 1.5h18.62a1 1 0 0 0 .87-1.5L13.71 3.86a1 1 0 0 0-1.72 0Z" />
  </svg>
)

// Modal Scan QR Pickup (Modul 12) -- dibuka dari tombol "Scan QR" di topbar
// /kasir. Kamera device dipakai untuk baca QR dari halaman /order/:token
// milik customer online, lalu diverifikasi & ditandai 'completed' lewat
// ordersApi.verifyPickup (RLS langsung, lihat komentar di file itu).
export default function ScanQrModal({ onClose, broadcast }) {
  const videoRef = useRef(null)
  const scannerRef = useRef(null)
  const busyRef = useRef(false) // cegah 2 frame kamera trigger verifikasi bersamaan

  const [cameraError, setCameraError] = useState('')
  const [manualToken, setManualToken] = useState('')
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState(null) // { ok, reason, message, order? }

  // Nyalakan kamera begitu modal dibuka & belum ada hasil. Berhenti otomatis
  // begitu ada hasil scan (supaya tidak terus decode QR yang sama), dan saat
  // modal ditutup / unmount (cleanup di bawah, cegah kamera nyala terus di
  // background setelah modal ditutup).
  useEffect(() => {
    if (result || !videoRef.current) return undefined

    let cancelled = false

    QrScanner.hasCamera()
      .then((hasCamera) => {
        if (cancelled) return
        if (!hasCamera) {
          setCameraError('Kamera tidak ditemukan di device ini.')
          return
        }
        const scanner = new QrScanner(
          videoRef.current,
          (res) => handleDecoded(res?.data ?? res),
          {
            preferredCamera: 'environment',
            highlightScanRegion: true,
            highlightCodeOutline: true,
            maxScansPerSecond: 5,
          }
        )
        scannerRef.current = scanner
        scanner.start().catch((err) => {
          if (!cancelled) {
            setCameraError(
              err?.message?.includes('NotAllowedError') || err?.name === 'NotAllowedError'
                ? 'Izin kamera ditolak. Aktifkan izin kamera di browser lalu coba lagi, atau input manual di bawah.'
                : 'Tidak bisa mengakses kamera. Input manual di bawah bisa dipakai sebagai gantinya.'
            )
          }
        })
      })
      .catch(() => {
        if (!cancelled) setCameraError('Tidak bisa mendeteksi kamera di device ini.')
      })

    return () => {
      cancelled = true
      scannerRef.current?.stop()
      scannerRef.current?.destroy()
      scannerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result])

  async function runVerification(scannedText) {
    if (busyRef.current) return
    busyRef.current = true
    setChecking(true)
    try {
      const res = await verifyPickup(scannedText, { broadcast })
      setResult(res)
    } catch (err) {
      setResult({ ok: false, reason: 'error', message: err.message || 'Gagal memverifikasi order.' })
    } finally {
      setChecking(false)
      busyRef.current = false
    }
  }

  function handleDecoded(text) {
    if (busyRef.current || result) return
    scannerRef.current?.stop()
    runVerification(text)
  }

  function handleManualSubmit(e) {
    e.preventDefault()
    if (!manualToken.trim() || checking) return
    runVerification(manualToken.trim())
  }

  function handleScanAgain() {
    setResult(null)
    setManualToken('')
    setCameraError('')
  }

  return (
    <div className="fixed inset-0 bg-ink-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
      <div className="glass-light rounded-3xl p-6 w-full max-w-sm animate-scale-in">
        <div className="flex justify-between items-center mb-4">
          <h2 className="font-display text-lg text-ink-900 flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-gradient-brand text-white flex items-center justify-center">
              {ICON_SCAN}
            </span>
            Scan QR Pickup
          </h2>
          <button
            onClick={onClose}
            aria-label="Tutup"
            className="w-8 h-8 rounded-full flex items-center justify-center text-ink-600 hover:bg-ink-900/5"
          >
            <span className="w-4 h-4 block">{ICON_CLOSE}</span>
          </button>
        </div>

        {!result && (
          <>
            {!cameraError ? (
              <div className="relative aspect-square rounded-2xl overflow-hidden bg-ink-900 border border-ink-900/15">
                {/* qr-scanner nempel langsung ke elemen <video> ini */}
                <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
                {checking && (
                  <div className="absolute inset-0 bg-ink-900/60 flex items-center justify-center text-white text-sm text-center px-4">
                    Memverifikasi order…
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-ink-900/5 border border-dashed border-ink-900/15 p-4 text-sm text-ink-600 text-center">
                <span className="text-2xl block mb-1">📷</span>
                <p>{cameraError}</p>
              </div>
            )}

            <p className="text-xs text-ink-600/80 text-center mt-3">
              Arahkan kamera ke QR di halaman pickup customer.
            </p>

            <form onSubmit={handleManualSubmit} className="mt-4 flex gap-2">
              <input
                type="text"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="atau tempel link/kode order manual"
                className="field-input text-sm"
                disabled={checking}
              />
              <button
                type="submit"
                disabled={checking || !manualToken.trim()}
                className="btn-brand shrink-0"
              >
                Cek
              </button>
            </form>
          </>
        )}

        {result && (
          <div className="text-center py-2">
            <span
              className={`w-14 h-14 rounded-full mx-auto flex items-center justify-center mb-3 ${
                result.ok ? 'bg-emerald-500 text-white' : 'bg-brand-red-500 text-white'
              }`}
            >
              {result.ok ? ICON_CHECK : ICON_WARN}
            </span>
            <p className="font-display text-base text-ink-900 mb-1">
              {result.ok ? 'Order berhasil diambil!' : 'Tidak bisa diproses'}
            </p>
            <p className="text-sm text-ink-600 mb-4">{result.message}</p>

            {result.order && (
              <div className="glass rounded-xl p-3 text-left text-sm text-ink-900 mb-4">
                <p className="font-medium">{result.order.nama_customer || 'Customer'}</p>
                <p className="text-ink-600">{formatRupiah(result.order.total)}</p>
              </div>
            )}

            <button onClick={handleScanAgain} className="btn-brand w-full">
              Scan Lagi
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
