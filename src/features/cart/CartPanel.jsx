import { useState } from 'react'
import { validateVoucherCode } from '../vouchers/vouchersApi'

function formatRupiah(value) {
  return Number(value).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

const ICON_TRASH = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
    <path d="M4 7h16" /><path d="M10 11v6M14 11v6" />
    <path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
    <path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" />
  </svg>
)

const ICON_TICKET = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
    <path d="M4 9a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.5a1.5 1.5 0 0 0 0 3V15a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.5a1.5 1.5 0 0 0 0-3z" />
  </svg>
)

const ICON_CART = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
    <circle cx="9" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" />
    <path d="M2.5 3h2l2.3 11.4a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 2-1.6L21 7.5H6" />
  </svg>
)

const ICON_CLOSE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
)

export default function CartPanel({ cart, onCheckout, onClose }) {
  const { items, voucher, setVoucher, incrementItem, decrementItem, removeItem, subtotal, diskon, total } = cart
  const [voucherInput, setVoucherInput] = useState('')
  const [voucherStatus, setVoucherStatus] = useState('')
  const [checking, setChecking] = useState(false)

  const totalQty = items.reduce((sum, it) => sum + it.qty, 0)

  async function handleApplyVoucher(e) {
    e.preventDefault()
    setChecking(true)
    setVoucherStatus('')
    try {
      const result = await validateVoucherCode(voucherInput, subtotal)
      setVoucher(result)
      setVoucherStatus(`Voucher "${result.code}" diterapkan (-${result.persen_diskon}%).`)
    } catch (err) {
      setVoucherStatus(err.message)
    } finally {
      setChecking(false)
    }
  }

  function handleRemoveVoucher() {
    setVoucher(null)
    setVoucherInput('')
    setVoucherStatus('')
  }

  return (
    <div className="glass-light rounded-3xl p-4 md:p-5 flex flex-col h-full">
      {/* Handle drag khusus tampilan bottom-sheet mobile */}
      {onClose && <div className="sheet-handle mb-3 lg:hidden" />}

      <div className="flex items-center justify-between mb-3">
        <h2 className="font-display text-lg text-ink-900 flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-gradient-brand text-white flex items-center justify-center shadow-md shadow-black/10">
            {ICON_CART}
          </span>
          Keranjang
          {totalQty > 0 && (
            <span className="text-xs font-semibold bg-brand-yellow-400/50 text-ink-900 rounded-full px-2 py-0.5">
              {totalQty}
            </span>
          )}
        </h2>
        {onClose && (
          <button onClick={onClose} aria-label="Tutup keranjang" className="w-8 h-8 rounded-full flex items-center justify-center text-ink-600 hover:bg-ink-900/5 lg:hidden">
            <span className="w-4 h-4 block">{ICON_CLOSE}</span>
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto space-y-2 min-h-[100px] pr-0.5">
        {items.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-2 text-center py-10 text-ink-600">
            <span className="text-3xl">🍗</span>
            <p className="text-sm">Belum ada item.</p>
            <p className="text-xs">Pilih produk untuk mulai transaksi.</p>
          </div>
        )}
        {items.map((it) => (
          <div key={it.key} className="flex items-center justify-between gap-2 bg-white/75 rounded-xl px-3 py-2 transition-colors hover:bg-white/90">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink-900 truncate">{it.nama}</p>
              <p className="text-xs text-ink-600">{it.rasa} · {formatRupiah(it.harga_satuan)}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={() => decrementItem(it.key)} aria-label="Kurangi" className="qty-btn text-sm">−</button>
              <span className="text-sm w-5 text-center font-medium text-ink-900">{it.qty}</span>
              <button onClick={() => incrementItem(it.key)} aria-label="Tambah" className="qty-btn text-sm">+</button>
              <button
                onClick={() => removeItem(it.key)}
                aria-label="Hapus item"
                className="w-6 h-6 rounded-full flex items-center justify-center text-ink-600 hover:text-brand-red-600 hover:bg-brand-red-50 transition-colors ml-1"
              >
                {ICON_TRASH}
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="pt-3 mt-3 border-t border-ink-900/10 space-y-2.5">
        {!voucher ? (
          <form onSubmit={handleApplyVoucher} className="flex gap-2">
            <input
              value={voucherInput}
              onChange={(e) => setVoucherInput(e.target.value)}
              placeholder="Kode voucher"
              className="field-input flex-1 min-w-0 text-sm py-1.5"
            />
            <button type="submit" disabled={checking || !voucherInput} className="btn-ghost shrink-0 text-sm px-3">
              {checking ? (
                <span className="w-3.5 h-3.5 border-2 border-ink-900/30 border-t-ink-900 rounded-full animate-spin-slow" />
              ) : (
                'Pakai'
              )}
            </button>
          </form>
        ) : (
          <div className="badge-status badge-status--on flex items-center justify-between w-full rounded-xl! px-3 py-1.5">
            <span className="flex items-center gap-1.5">
              {ICON_TICKET} Voucher {voucher.code} (-{voucher.persen_diskon}%)
            </span>
            <button onClick={handleRemoveVoucher} className="text-ink-600 hover:underline text-xs">Batal</button>
          </div>
        )}
        {voucherStatus && <p className="text-xs text-ink-600">{voucherStatus}</p>}

        <div className="flex justify-between text-sm text-ink-600">
          <span>Subtotal</span>
          <span>{formatRupiah(subtotal)}</span>
        </div>
        {diskon > 0 && (
          <div className="flex justify-between text-sm text-brand-red-600 font-medium">
            <span>Diskon</span>
            <span>-{formatRupiah(diskon)}</span>
          </div>
        )}
        <div className="flex justify-between text-base font-semibold text-ink-900 pt-1 border-t border-ink-900/10">
          <span className="font-display">Total</span>
          <span className="font-display text-lg">{formatRupiah(total)}</span>
        </div>

        <button
          onClick={onCheckout}
          disabled={items.length === 0}
          className="btn-brand w-full rounded-2xl! py-2.5! mt-1"
        >
          Bayar
        </button>
      </div>
    </div>
  )
}
