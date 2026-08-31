import { supabase } from '../../lib/supabaseClient'

// Modul 8 akan menambahkan RPC `validate_voucher(code, subtotal)` di server
// (SECURITY DEFINER) supaya tabel `vouchers` tidak perlu di-SELECT langsung
// dari client (ARCHITECTURE.md §3 & §5.1 — cegah enumerasi kode voucher).
// Untuk Modul 5, fungsi ini sudah dipanggil dari UI kasir supaya alur cart
// sudah siap dipakai begitu Modul 8 selesai — kalau RPC belum ada di server,
// kita tangani errornya dengan pesan yang jelas, bukan bikin UI crash.
export async function validateVoucherCode(code, subtotal) {
  const trimmed = code.trim()
  if (!trimmed) throw new Error('Masukkan kode voucher terlebih dahulu.')

  const { data, error } = await supabase.rpc('validate_voucher', {
    p_code: trimmed,
    p_subtotal: subtotal,
  })

  if (error) {
    // Kode 42883 = function does not exist -> RPC Modul 8 belum dibuat.
    if (error.code === '42883' || /function .* does not exist/i.test(error.message)) {
      throw new Error('Sistem voucher belum aktif (Modul 8 belum dikerjakan).')
    }
    throw new Error(error.message)
  }

  if (!data || data.valid === false) {
    throw new Error(data?.message || 'Kode voucher tidak valid.')
  }

  return {
    id: data.id,
    code: data.code,
    persen_diskon: Number(data.persen_diskon),
  }
}
