import { useEffect, useRef, useState } from 'react'
import { getStoreChannel, REALTIME_EVENTS } from '../lib/realtime'
import { saveDisplaySnapshot, loadDisplaySnapshot } from '../features/cart/displayStateStorage'

// Dipakai di /kasir: kirim snapshot cart ke channel setiap kali berubah,
// supaya /display bisa mirror tanpa perlu polling atau refresh manual.
// Pakai Broadcast (bukan Postgres Changes) sesuai ARCHITECTURE.md §0.4 —
// cart belum tentu tersimpan ke DB tiap keystroke, jadi broadcast lebih ringan.
export function useBroadcastCart(snapshot) {
  const channelRef = useRef(null)
  const readyRef = useRef(false)
  // Simpan snapshot TERBARU di ref supaya bisa dikirim ulang begitu channel
  // baru selesai SUBSCRIBED (lihat komentar di bawah) tanpa perlu menunggu
  // effect [snapshot] berikutnya.
  const snapshotRef = useRef(snapshot)
  snapshotRef.current = snapshot

  useEffect(() => {
    const channel = getStoreChannel()
    channel.subscribe((status) => {
      readyRef.current = status === 'SUBSCRIBED'
      // BUG FIX: sebelumnya, kalau snapshot berubah PERSIS di sekitar waktu
      // channel baru selesai subscribe (mis. langsung setelah kasir buka
      // /kasir, atau tepat setelah cart di-reset), broadcast di effect
      // [snapshot] di bawah bisa "kepental" -- terkirim sebelum
      // readyRef.current sempat jadi true, jadi diam-diam di-skip
      // (`if (!channel || !readyRef.current) return`). Akibatnya /display
      // nyangkut nampilin data cart yang basi sampai ada perubahan cart
      // BERIKUTNYA yang berhasil terkirim. Fix: begitu channel beneran
      // SUBSCRIBED, langsung kirim snapshot TERBARU juga di sini -- supaya
      // kalau ada broadcast yang kepental tadi, /display tetap dapat versi
      // terkininya begitu koneksi siap, tanpa perlu menunggu perubahan cart
      // lain lagi.
      if (status === 'SUBSCRIBED') {
        channel.send({
          type: 'broadcast',
          event: REALTIME_EVENTS.CART_UPDATE,
          payload: snapshotRef.current,
        })
      }
    })
    channelRef.current = channel

    return () => {
      channel.unsubscribe()
      channelRef.current = null
      readyRef.current = false
    }
  }, [])

  useEffect(() => {
    const channel = channelRef.current
    if (!channel || !readyRef.current) return
    channel.send({
      type: 'broadcast',
      event: REALTIME_EVENTS.CART_UPDATE,
      payload: snapshot,
    })
  }, [snapshot])
}

// Dipakai di /display: subscribe ke channel yang sama, render ulang begitu
// ada event cart_update masuk. Tanpa login (PRD.md §4.1) — halaman ini
// murni penampil, tidak pernah menulis apapun ke channel.
//
// Mulai dari cache localStorage (bukan null) supaya /display tidak balik
// ke layar kosong dulu saat reload/hard reload -- snapshot terakhir yang
// pernah diterima langsung tampil, lalu di-refresh lagi begitu broadcast
// baru masuk (lihat displayStateStorage.js).
export function useCartMirror() {
  const [snapshot, setSnapshot] = useState(() => loadDisplaySnapshot())
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    const channel = getStoreChannel()

    channel.on('broadcast', { event: REALTIME_EVENTS.CART_UPDATE }, ({ payload }) => {
      setSnapshot(payload)
      saveDisplaySnapshot(payload)
    })

    channel.subscribe((status) => {
      setConnected(status === 'SUBSCRIBED')
    })

    return () => {
      channel.unsubscribe()
    }
  }, [])

  return { snapshot, connected }
}

// Dipakai kasir untuk mengirim event selain cart_update (QR ready), dan oleh
// display untuk mendengarkan qr_ready & payment_success. Dipisah dari 2 hook
// di atas supaya tidak semua komponen ikut ter-render ulang tiap cart_update.
export function useSendBroadcast() {
  const channelRef = useRef(null)

  useEffect(() => {
    const channel = getStoreChannel()
    channel.subscribe()
    channelRef.current = channel
    return () => {
      channel.unsubscribe()
      channelRef.current = null
    }
  }, [])

  return (event, payload) => {
    channelRef.current?.send({ type: 'broadcast', event, payload })
  }
}

// callbacks dibungkus ref supaya effect tidak subscribe-unsubscribe ulang
// tiap kali komponen pemanggil re-render dengan fungsi baru.
export function usePaymentEvents({ onQrReady, onPaymentSuccess, onQrExpired, onPaymentCancelled } = {}) {
  const onQrReadyRef = useRef(onQrReady)
  const onPaymentSuccessRef = useRef(onPaymentSuccess)
  const onQrExpiredRef = useRef(onQrExpired)
  const onPaymentCancelledRef = useRef(onPaymentCancelled)
  onQrReadyRef.current = onQrReady
  onPaymentSuccessRef.current = onPaymentSuccess
  onQrExpiredRef.current = onQrExpired
  onPaymentCancelledRef.current = onPaymentCancelled

  useEffect(() => {
    const channel = getStoreChannel()
    channel.on('broadcast', { event: REALTIME_EVENTS.QR_READY }, ({ payload }) => {
      onQrReadyRef.current?.(payload)
    })
    channel.on('broadcast', { event: REALTIME_EVENTS.PAYMENT_SUCCESS }, ({ payload }) => {
      onPaymentSuccessRef.current?.(payload)
    })
    // Modul QRIS 15 menit: kasir broadcast ini kalau QR belum dibayar sampai
    // waktu habis -- /display dengarkan supaya bisa bersihkan QR walau timer
    // lokalnya sendiri (jaga-jaga device drift/telat).
    channel.on('broadcast', { event: REALTIME_EVENTS.QR_EXPIRED }, ({ payload }) => {
      onQrExpiredRef.current?.(payload)
    })
    // Kasir batalkan transaksi QRIS secara manual dari popup pembayaran --
    // /display dengarkan supaya QR ikut hilang + tampil pesan dibatalkan.
    channel.on('broadcast', { event: REALTIME_EVENTS.PAYMENT_CANCELLED }, ({ payload }) => {
      onPaymentCancelledRef.current?.(payload)
    })
    channel.subscribe()
    return () => channel.unsubscribe()
  }, [])
}
