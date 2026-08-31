import { supabase } from '../../lib/supabaseClient'
import { getStoreChannel, REALTIME_EVENTS } from '../../lib/realtime'

// Beritahu halaman /order/:token milik customer bahwa QR-nya baru saja
// di-scan kasir, supaya halaman itu bisa auto-update (hapus QR + tampilkan
// notifikasi "sudah discan") TANPA customer perlu reload. Dibungkus
// try/catch di pemanggil -- gagal broadcast tidak boleh menggagalkan hasil
// scan yang sudah tersimpan di DB.
//
// PENTING (root cause bug sebelumnya): versi awal function ini SELALU bikin
// channel baru khusus untuk 1x kirim (subscribe -> send -> unsubscribe).
// Ternyata `channel.send()` untuk tipe 'broadcast' TIDAK menunggu
// konfirmasi sampai ke server kecuali channel-nya dibuat dengan
// `config.broadcast.ack: true` -- defaultnya `send()` resolve duluan
// walau pesannya belum tentu benar-benar terkirim. Jadi walaupun sudah
// di-`await`, `channel.unsubscribe()` yang dipanggil sesudahnya tetap bisa
// "membunuh" koneksi sebelum broadcast-nya sampai ke server -> event
// order_completed hilang & customer harus reload manual.
//
// Fix sesungguhnya: JANGAN bikin channel sekali-pakai sama sekali.
// Dashboard.jsx (`/kasir`) sudah punya channel `store-main-channel` yang
// hidup terus selama halaman kasir dibuka (`useSendBroadcast()` di
// hooks/useRealtimeCart.js -- pola yang sama sudah dipakai untuk event
// qr_ready & qr_expired dan sudah terbukti jalan). verifyPickup sekarang
// menerima `broadcast` (fungsi `sendBroadcast` itu sendiri) dari
// ScanQrModal -> Dashboard, dan kirim lewat channel yang SUDAH subscribed
// itu -- tidak ada lagi subscribe/unsubscribe dadakan per scan.
//
// `getStoreChannel({ ack: true })` di bawah cuma dipertahankan sebagai
// fallback kalau suatu saat verifyPickup dipanggil dari tempat yang tidak
// (belum) punya channel long-lived (mis. dipanggil di luar ScanQrModal) --
// fallback ini pakai `ack: true` supaya `channel.send()` beneran menunggu
// konfirmasi sampai ke server sebelum unsubscribe, bukan asal resolve.
async function broadcastOrderCompletedFallback(order) {
  const channel = getStoreChannel({ config: { broadcast: { ack: true } } })
  await new Promise((resolve, reject) => {
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        resolve()
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        reject(new Error(`Gagal konek ke channel realtime (status: ${status})`))
      }
    })
  })
  await channel.send({
    type: 'broadcast',
    event: REALTIME_EVENTS.ORDER_COMPLETED,
    payload: { order_id: order.id, order_token: order.order_token },
  })
  channel.unsubscribe()
}

// QR pickup isinya URL "https://domain.com/order/{order_token}" (ARCHITECTURE.md
// §0.3). Tetap terima token/UUID mentah sebagai fallback -- dipakai juga saat
// kasir input manual (tempel link atau ketik token langsung).
export function extractOrderToken(scannedText) {
  const raw = (scannedText || '').trim()
  if (!raw) return ''

  try {
    const url = new URL(raw)
    const segments = url.pathname.split('/').filter(Boolean)
    const last = segments[segments.length - 1]
    if (last) return last
  } catch {
    // Bukan URL valid -> anggap input-nya sudah berupa token/UUID mentah.
  }
  return raw
}

// Verifikasi QR pickup & tandai order 'completed' kalau valid.
//
// Modul 18 (security hardening): sebelumnya function ini SELECT lalu UPDATE
// langsung ke tabel `orders` lewat RLS "orders_update_staff" -- policy itu
// SUDAH DICABUT (migration 0006_orders_security_hardening.sql) karena
// row-level security tidak membatasi kolom mana yang boleh diubah (kasir
// manapun secara teknis bisa UPDATE kolom apa saja, bukan cuma status
// pickup). Sekarang seluruh logic verifikasi (semua reason/message di
// bawah dipertahankan 1:1 -- lihat migration 0006 untuk detail) dipindah ke
// RPC `verify_order_pickup` (SECURITY DEFINER), guard atomic
// `status='paid' and sudah_diambil=false` tetap sama persis untuk mencegah
// double-redeem (ARCHITECTURE.md §5.11).
export async function verifyPickup(scannedText, { broadcast } = {}) {
  const orderToken = extractOrderToken(scannedText)
  if (!orderToken) {
    return { ok: false, reason: 'invalid', message: 'QR tidak terbaca / kode kosong.' }
  }

  const { data, error } = await supabase.rpc('verify_order_pickup', { p_order_token: orderToken })

  if (error) {
    return { ok: false, reason: 'error', message: error.message }
  }

  if (!data.ok) {
    return data
  }

  const updated = data.order

  // Beritahu halaman QR milik customer (kalau tabnya masih terbuka) supaya
  // langsung update tanpa reload. Gagal broadcast tidak boleh menggagalkan
  // hasil scan yang sudah tersimpan -- cukup dicatat di console.
  const eventPayload = { order_id: updated.id, order_token: updated.order_token }
  try {
    if (broadcast) {
      // Channel long-lived milik Dashboard.jsx -- sudah subscribed, tidak
      // ada delay/race subscribe-unsubscribe sama sekali.
      broadcast(REALTIME_EVENTS.ORDER_COMPLETED, eventPayload)
    } else {
      await broadcastOrderCompletedFallback(updated)
    }
  } catch (broadcastErr) {
    console.error('Gagal broadcast order_completed:', broadcastErr)
  }

  return { ok: true, order: updated }
}
