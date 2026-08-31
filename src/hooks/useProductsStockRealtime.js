import { useEffect } from 'react'
import { supabase } from '../lib/supabaseClient'

// Modul 17 (stok produk, permintaan owner): dengar perubahan tabel
// `products` langsung lewat Supabase Realtime "Postgres Changes" -- SENGAJA
// beda mekanisme dari cart kasir<->display (yang pakai Broadcast manual di
// store-main-channel, lihat lib/realtime.js & ARCHITECTURE.md §0.4).
// Alasan pakai Postgres Changes di sini: kasir bisa ubah stok dari
// /kasir DAN stok juga otomatis berkurang lewat Edge Function saat checkout
// (server-side, bukan lewat broadcast manapun) -- kalau dengar dari DB
// langsung, kedua sumber perubahan itu otomatis tertangkap tanpa perlu tiap
// pemanggil checkout ikut broadcast manual juga.
//
// RLS "products_select_active" (Modul 2) tetap berlaku untuk anon/publik --
// hanya perubahan produk yang aktif=true yang akan diterima di sisi publik.
//
// onChange dipanggil dengan payload Supabase Realtime asli
// ({ eventType, new, old }) supaya pemanggil bebas menentukan cara merge ke
// state lokalnya masing-masing (Home.jsx & KasirDashboard beda struktur state).
export function useProductsStockRealtime(onChange) {
  useEffect(() => {
    const channel = supabase
      .channel('products-stock-changes')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'products' },
        (payload) => onChange(payload)
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onChange dianggap stabil dari pemanggil (lihat catatan di Home.jsx/Dashboard.jsx)
  }, [])
}
