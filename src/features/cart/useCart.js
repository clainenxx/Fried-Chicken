import { useMemo, useState } from 'react'

// Key unik per baris cart = product_id + rasa, karena produk yang sama dengan
// rasa berbeda harus jadi baris terpisah (bukan digabung qty-nya).
function lineKey(productId, rasa) {
  return `${productId}::${rasa}`
}

export function useCart() {
  const [items, setItems] = useState([]) // { key, product_id, nama, rasa, harga_satuan, qty }
  const [voucher, setVoucher] = useState(null) // { id, code, persen_diskon } | null

  function addItem(product, rasa) {
    const key = lineKey(product.id, rasa)
    setItems((prev) => {
      const existing = prev.find((it) => it.key === key)
      if (existing) {
        return prev.map((it) =>
          it.key === key ? { ...it, qty: it.qty + 1 } : it
        )
      }
      return [
        ...prev,
        {
          key,
          product_id: product.id,
          nama: product.nama,
          rasa,
          harga_satuan: Number(product.harga),
          qty: 1,
        },
      ]
    })
  }

  function incrementItem(key) {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, qty: it.qty + 1 } : it)))
  }

  function decrementItem(key) {
    setItems((prev) =>
      prev
        .map((it) => (it.key === key ? { ...it, qty: it.qty - 1 } : it))
        // qty 0 otomatis hilang dari cart, jadi tombol "-" bisa dobel fungsi sebagai hapus
        .filter((it) => it.qty > 0)
    )
  }

  function removeItem(key) {
    setItems((prev) => prev.filter((it) => it.key !== key))
  }

  function clearCart() {
    setItems([])
    setVoucher(null)
  }

  const subtotal = useMemo(
    () => items.reduce((sum, it) => sum + it.harga_satuan * it.qty, 0),
    [items]
  )

  // Diskon dihitung di sini hanya untuk tampilan real-time ke kasir.
  // ARCHITECTURE.md §5.3: ini TIDAK boleh jadi sumber kebenaran final — saat
  // submit transaksi, persentase & syarat voucher wajib divalidasi ulang
  // server-side (RPC, Modul 8), bukan percaya angka dari state ini.
  const diskon = useMemo(() => {
    if (!voucher) return 0
    return Math.round((subtotal * voucher.persen_diskon) / 100)
  }, [subtotal, voucher])

  const total = Math.max(0, subtotal - diskon)

  return {
    items,
    voucher,
    setVoucher,
    addItem,
    incrementItem,
    decrementItem,
    removeItem,
    clearCart,
    subtotal,
    diskon,
    total,
  }
}
