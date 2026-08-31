import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { validateVoucherCode } from '../../features/vouchers/vouchersApi'

function formatRupiah(value) {
  return Number(value || 0).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
}

const ICON_TICKET = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
    <path d="M4 9a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.5a1.5 1.5 0 0 0 0 3V15a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.5a1.5 1.5 0 0 0 0-3z" />
  </svg>
)

export default function CartDrawer({ open, onClose, cart }) {
  const navigate = useNavigate()
  const { items, incrementItem, decrementItem, removeItem, subtotal, voucher, setVoucher, diskon, total } = cart
  const [voucherInput, setVoucherInput] = useState('')
  const [voucherStatus, setVoucherStatus] = useState('')
  const [checking, setChecking] = useState(false)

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
    <>
      <div
        onClick={onClose}
        className={`fixed inset-0 z-[60] bg-ink-900/40 backdrop-blur-sm transition-opacity duration-300 ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <aside
        className={`fixed right-0 top-0 z-[70] flex h-full w-full max-w-sm flex-col bg-surface-soft shadow-2xl transition-transform duration-300 ease-out ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-ink-900/10 px-5 py-4">
          <h2 className="font-display text-lg text-ink-900">Keranjang Kamu</h2>
          <button
            onClick={onClose}
            aria-label="Tutup keranjang"
            className="grid h-8 w-8 place-items-center rounded-full text-ink-600 transition-colors hover:bg-ink-900/5"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-ink-600">
              <span className="text-3xl">🛒</span>
              <p className="text-sm">Keranjang masih kosong.</p>
              <p className="text-xs">Yuk pilih menu favoritmu dulu.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {items.map((it) => (
                <li key={it.key} className="flex items-center gap-3 rounded-xl bg-white/80 p-3 shadow-sm">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-ink-900/10">
                    {it.gambar_url && (
                      <img src={it.gambar_url} alt={it.nama} className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink-900">{it.nama}</p>
                    <p className="text-xs text-ink-600">{it.rasa} · {formatRupiah(it.harga_satuan)}</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        onClick={() => decrementItem(it.key)}
                        aria-label="Kurangi"
                        className="grid h-6 w-6 place-items-center rounded-full bg-brand-red-500 text-xs leading-none text-white transition-colors hover:bg-brand-red-600"
                      >
                        −
                      </button>
                      <span className="w-5 text-center text-sm">{it.qty}</span>
                      <button
                        onClick={() => incrementItem(it.key)}
                        aria-label="Tambah"
                        className="grid h-6 w-6 place-items-center rounded-full bg-brand-red-500 text-xs leading-none text-white transition-colors hover:bg-brand-red-600"
                      >
                        +
                      </button>
                      <button
                        onClick={() => removeItem(it.key)}
                        className="ml-1 text-xs text-ink-600 hover:text-brand-red-600 hover:underline"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                  <p className="shrink-0 text-sm font-semibold text-ink-900">
                    {formatRupiah(it.harga_satuan * it.qty)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-ink-900/10 px-5 py-4">
          {items.length > 0 && (
            <div className="mb-3">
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
              {voucherStatus && <p className="mt-1.5 text-xs text-ink-600">{voucherStatus}</p>}
            </div>
          )}

          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="text-ink-600">Subtotal</span>
            <span className="text-ink-900">{formatRupiah(subtotal)}</span>
          </div>
          {diskon > 0 && (
            <div className="mb-1 flex items-center justify-between text-sm font-medium text-brand-red-600">
              <span>Diskon</span>
              <span>-{formatRupiah(diskon)}</span>
            </div>
          )}
          <div className="mb-3 flex items-center justify-between text-sm">
            <span className="text-ink-600">Total</span>
            <span className="font-display text-lg text-ink-900">{formatRupiah(total)}</span>
          </div>
          <button
            onClick={() => { onClose(); navigate('/checkout') }}
            disabled={items.length === 0}
            className="w-full rounded-xl bg-gradient-brand py-3 text-sm font-semibold text-white shadow-md transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
          >
            Checkout Sekarang
          </button>
        </div>
      </aside>
    </>
  )
}
