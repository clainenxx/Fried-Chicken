import { supabase } from '../../lib/supabaseClient'

// Modul 17 (permintaan owner, stok produk): SET angka stok produk lewat RPC
// `update_product_stock` (bukan UPDATE langsung ke tabel) -- RPC ini
// SECURITY DEFINER & sengaja hanya mengizinkan kolom `stock` yang berubah,
// jadi kasir tidak butuh (dan tidak dapat) akses UPDATE penuh ke tabel
// `products` (harga/nama/kategori tetap admin-only, lihat migration
// 0005_product_stock.sql & ARCHITECTURE.md §5.1).
export async function updateProductStock(productId, stock) {
  const { data, error } = await supabase.rpc('update_product_stock', {
    p_product_id: productId,
    p_stock: stock,
  })

  if (error) throw new Error(error.message)
  return data
}
