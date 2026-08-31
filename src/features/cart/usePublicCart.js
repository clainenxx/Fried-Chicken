import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { validateVoucherCode } from '../vouchers/vouchersApi'

// Cart customer online (dipakai di Home / nanti /cart /checkout).
// SENGAJA terpisah dari `useCart` (dipakai kasir walk-in di /kasir) karena
// dua konteks ini berbeda: cart publik perlu persist ke localStorage supaya
// tidak hilang kalau customer reload / pindah halaman ke /cart, sedangkan
// cart kasir hidup selama sesi transaksi di device kasir saja.
const STORAGE_KEY = 'ayamku_public_cart_v1'
// Kode voucher (BUKAN persen_diskon-nya) disimpan terpisah di sessionStorage
// supaya bertahan saat pindah halaman (mis. drawer di `/` -> `/checkout`,
// yang masing-masing mount instance hook baru) — sessionStorage dipilih
// (bukan localStorage) supaya otomatis hilang begitu tab ditutup, bukan
// menempel selamanya seperti item keranjang.
const VOUCHER_CODE_KEY = 'ayamku_public_voucher_code_v1'

function lineKey(productId, rasa) {
  return `${productId}::${rasa}`
}

function loadInitial() {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function loadStoredVoucherCode() {
  if (typeof window === 'undefined') return ''
  try {
    return window.sessionStorage.getItem(VOUCHER_CODE_KEY) || ''
  } catch {
    return ''
  }
}

export function usePublicCart() {
  const [items, setItems] = useState(loadInitial)
  const [justAddedKey, setJustAddedKey] = useState(null)
  const addedTimerRef = useRef(null)
  // Voucher (Modul 8): { id, code, persen_diskon } | null. Angka diskonnya
  // sendiri TIDAK dipersist — begitu hook ini mount ulang (pindah halaman),
  // §di bawah otomatis re-validasi ke server pakai kode yang tersimpan di
  // sessionStorage, bukan percaya angka lama dari cache.
  const [voucher, setVoucher] = useState(null)
  const revalidatedRef = useRef(false)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      // localStorage penuh/diblok browser — abaikan, cart tetap jalan in-memory.
    }
  }, [items])

  // Bug fix: sebelumnya kode voucher sama sekali tidak dipersist, jadi
  // begitu customer pindah dari drawer (`/`) ke `/checkout`, voucher yang
  // sudah "aktif" hilang diam-diam (diskon balik jadi 0) walau item
  // keranjang tetap ada. Sekarang: begitu hook mount & subtotal sudah
  // tersedia, kalau ada kode tersimpan tapi voucher belum ke-load di
  // instance hook ini, validasi ulang otomatis ke server (tetap sesuai
  // ARCHITECTURE.md §5.3 — bukan percaya angka diskon lama).
  useEffect(() => {
    if (revalidatedRef.current) return
    if (voucher) return
    const storedCode = loadStoredVoucherCode()
    if (!storedCode || items.length === 0) return
    revalidatedRef.current = true
    const currentSubtotal = items.reduce((sum, it) => sum + it.harga_satuan * it.qty, 0)
    validateVoucherCode(storedCode, currentSubtotal)
      .then((result) => setVoucher(result))
      .catch(() => {
        // Voucher sudah tidak valid lagi (expired/nonaktif/di bawah min
        // belanja) — bersihkan kode tersimpan supaya tidak coba-coba lagi.
        try {
          window.sessionStorage.removeItem(VOUCHER_CODE_KEY)
        } catch {
          // ignore
        }
      })
  }, [items, voucher])

  const setVoucherPersisted = useCallback((next) => {
    setVoucher(next)
    revalidatedRef.current = true
    try {
      if (next?.code) {
        window.sessionStorage.setItem(VOUCHER_CODE_KEY, next.code)
      } else {
        window.sessionStorage.removeItem(VOUCHER_CODE_KEY)
      }
    } catch {
      // ignore
    }
  }, [])

  const addItem = useCallback((product, rasa) => {
    const key = lineKey(product.id, rasa)
    setItems((prev) => {
      const existing = prev.find((it) => it.key === key)
      if (existing) {
        return prev.map((it) => (it.key === key ? { ...it, qty: it.qty + 1 } : it))
      }
      return [
        ...prev,
        {
          key,
          product_id: product.id,
          nama: product.nama,
          rasa,
          harga_satuan: Number(product.harga),
          gambar_url: product.gambar_url || null,
          qty: 1,
        },
      ]
    })
    setJustAddedKey(key)
    window.clearTimeout(addedTimerRef.current)
    addedTimerRef.current = window.setTimeout(() => setJustAddedKey(null), 1200)
  }, [])

  const incrementItem = useCallback((key) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, qty: it.qty + 1 } : it)))
  }, [])

  const decrementItem = useCallback((key) => {
    setItems((prev) =>
      prev
        .map((it) => (it.key === key ? { ...it, qty: it.qty - 1 } : it))
        .filter((it) => it.qty > 0)
    )
  }, [])

  const removeItem = useCallback((key) => {
    setItems((prev) => prev.filter((it) => it.key !== key))
  }, [])

  const clearCart = useCallback(() => {
    setItems([])
    setVoucherPersisted(null)
  }, [setVoucherPersisted])

  const subtotal = useMemo(
    () => items.reduce((sum, it) => sum + it.harga_satuan * it.qty, 0),
    [items]
  )

  const totalQty = useMemo(() => items.reduce((sum, it) => sum + it.qty, 0), [items])

  // Sama seperti `useCart` (kasir): angka diskon di sini HANYA untuk tampilan
  // real-time di cart. Saat checkout (Modul 10) wajib divalidasi ulang
  // server-side lewat RPC `validate_voucher`, bukan percaya angka ini
  // (ARCHITECTURE.md §5.3).
  const diskon = useMemo(() => {
    if (!voucher) return 0
    return Math.round((subtotal * voucher.persen_diskon) / 100)
  }, [subtotal, voucher])

  const total = Math.max(0, subtotal - diskon)

  return {
    items,
    voucher,
    setVoucher: setVoucherPersisted,
    addItem,
    incrementItem,
    decrementItem,
    removeItem,
    clearCart,
    subtotal,
    diskon,
    total,
    totalQty,
    justAddedKey,
  }
}
