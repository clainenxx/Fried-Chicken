import { supabase } from '../../lib/supabaseClient'

// Kasir hanya perlu produk aktif — RLS "products_select_active" (Modul 2)
// sudah menjamin ini di level database, query di sini cukup ikutan filter
// yang sama supaya konsisten dengan tampilan publik.
export async function fetchActiveProducts() {
  const { data, error } = await supabase
    .from('products')
    .select('id, nama, harga, kategori, flavors, gambar_url, aktif, stock')
    .eq('aktif', true)
    .order('kategori', { ascending: true })
    .order('nama', { ascending: true })

  if (error) throw new Error(error.message)
  return data || []
}
