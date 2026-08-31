// Edge Function: midtrans-webhook
// Dipanggil oleh SERVER MIDTRANS (bukan frontend kita) setiap ada perubahan
// status transaksi. Ini satu-satunya tempat status order boleh berubah jadi
// 'paid' untuk transaksi QRIS — TIDAK PERNAH dari request client manapun
// (ARCHITECTURE.md §5.2, AGENTS.md §4).
//
// Keamanan: request ini tidak membawa JWT Supabase (makanya verify_jwt
// dimatikan khusus function ini di supabase/config.toml), jadi verifikasi
// keasliannya pakai SIGNATURE KEY dari Midtrans sendiri:
//   signature = SHA512(order_id + status_code + gross_amount + ServerKey)
// Request yang signature-nya tidak cocok DITOLAK, tidak pernah diproses.
//
// Env var yang dibutuhkan (Supabase Dashboard -> Edge Functions -> Secrets):
// - SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY
// - MIDTRANS_SERVER_KEY (server key yang sama dengan kasir-checkout)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendEmail } from '../_shared/email.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const MIDTRANS_SERVER_KEY = Deno.env.get('MIDTRANS_SERVER_KEY') ?? ''
// URL frontend production/dev, dipakai buat bangun link /order/:token di email.
// Contoh: https://ayamku.netlify.app (TANPA trailing slash).
const PUBLIC_SITE_URL = Deno.env.get('PUBLIC_SITE_URL') ?? ''

const STORE_CHANNEL_NAME = 'store-main-channel' // harus sama persis dengan src/lib/realtime.js
const EVENT_PAYMENT_SUCCESS = 'payment_success'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function sha512Hex(text: string) {
  const data = new TextEncoder().encode(text)
  const hashBuffer = await crypto.subtle.digest('SHA-512', data)
  return [...new Uint8Array(hashBuffer)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  try {
    const notification = await req.json()
    const { order_id, status_code, gross_amount, signature_key, transaction_status, fraud_status } = notification

    if (!order_id || !status_code || !gross_amount || !signature_key) {
      return json({ error: 'Payload notifikasi tidak lengkap' }, 400)
    }

    const expectedSignature = await sha512Hex(order_id + status_code + gross_amount + MIDTRANS_SERVER_KEY)
    if (expectedSignature !== signature_key) {
      // Jangan bocorkan detail kenapa gagal — cukup tolak.
      return json({ error: 'Signature tidak valid' }, 403)
    }

    const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

    // Catat mentah dulu untuk audit trail, apapun hasil akhirnya nanti.
    await adminClient.from('payment_transactions').insert({
      order_id,
      midtrans_transaction_id: notification.transaction_id ?? null,
      status: transaction_status,
      raw_payload: notification,
    })

    const isPaid =
      (transaction_status === 'capture' && fraud_status === 'accept') ||
      transaction_status === 'settlement'

    if (isPaid) {
      const { data: updatedOrder, error: updateErr } = await adminClient
        .from('orders')
        .update({ status: 'paid' })
        .eq('id', order_id)
        .select('tipe, order_token, email, nama_customer, total')
        .single()

      if (updateErr) return json({ error: updateErr.message }, 500)

      // Email HANYA untuk order online (walk-in tidak selalu punya email,
      // dan customer-nya sudah di depan kasir juga — tidak perlu email).
      // Dibungkus try/catch terpisah: gagal kirim email TIDAK BOLEH bikin
      // webhook ini gagal (status order tetap harus 'paid').
      if (updatedOrder?.tipe === 'online') {
        try {
          const orderLink = PUBLIC_SITE_URL
            ? `${PUBLIC_SITE_URL}/order/${updatedOrder.order_token}`
            : `/order/${updatedOrder.order_token}`
          const totalFormatted = Number(updatedOrder.total || 0).toLocaleString('id-ID', {
            style: 'currency',
            currency: 'IDR',
            maximumFractionDigits: 0,
          })

          // 1) Email ke customer: link buat ditunjukin/discan kasir saat pickup.
          if (updatedOrder.email) {
            await sendEmail({
              to: updatedOrder.email,
              subject: 'Pesanan kamu sudah dibayar — AyamKu',
              html: `
                <p>Halo ${updatedOrder.nama_customer || 'Kak'},</p>
                <p>Pembayaran pesanan kamu senilai <strong>${totalFormatted}</strong> sudah berhasil.</p>
                <p>Tunjukkan halaman berikut ke kasir saat kamu tiba di toko untuk ambil pesanan:</p>
                <p><a href="${orderLink}">${orderLink}</a></p>
                <p>Simpan link ini — kalau tab browser kamu tertutup, buka lagi lewat email ini.</p>
              `,
            })
          }

          // 2) Email notifikasi ke toko: supaya kasir tahu ada order online baru masuk.
          const { data: settingRow } = await adminClient
            .from('settings')
            .select('value')
            .eq('key', 'notification_email')
            .single()

          if (settingRow?.value) {
            await sendEmail({
              to: settingRow.value,
              subject: 'Ada pesanan online baru — AyamKu',
              html: `
                <p>Ada pesanan online baru yang sudah dibayar.</p>
                <p><strong>Nama:</strong> ${updatedOrder.nama_customer || '-'}</p>
                <p><strong>Total:</strong> ${totalFormatted}</p>
                <p>Cek detail & siapkan pesanannya di tab "Pesanan" pada halaman <code>/admin</code>.</p>
              `,
            })
          }
        } catch (emailErr) {
          console.error('Gagal proses email order online:', (emailErr as Error).message)
        }
      }

      // Broadcast ke channel yang sama dipakai kasir & display (Modul 6),
      // supaya kedua layar reset otomatis begitu pembayaran server-side
      // benar-benar terkonfirmasi — bukan menebak dari sisi client.
      const realtimeClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
      const channel = realtimeClient.channel(STORE_CHANNEL_NAME)
      await new Promise<void>((resolve) => {
        channel.subscribe((subStatus) => {
          if (subStatus === 'SUBSCRIBED') {
            channel.send({
              type: 'broadcast',
              event: EVENT_PAYMENT_SUCCESS,
              payload: { order_id },
            })
            resolve()
          }
        })
      })
      await channel.unsubscribe()
    } else if (transaction_status === 'deny' || transaction_status === 'cancel' || transaction_status === 'expire') {
      // Modul 18 (security hardening, bagian dari fix Modul 17): guard
      // `.eq('status','pending')` SEBELUM update ke 'cancelled' -- dua
      // alasan. (1) Idempotency: Midtrans lazim kirim notifikasi webhook
      // duplikat untuk event yang sama; tanpa guard ini, order yang SUDAH
      // 'cancelled' dari notifikasi sebelumnya akan "diproses ulang" dan
      // stoknya di-restore DUA KALI (bug kalau dibiarkan). Dengan guard,
      // percobaan kedua tidak menemukan baris (`status` sudah bukan
      // 'pending' lagi) -> `cancelledOrder` null -> restore stok dilewati.
      // (2) Jaga-jaga race dengan pembatalan manual kasir (cancel_pending_order
      // RPC) yang pakai guard sama persis -- hanya salah satu yang menang.
      const { data: cancelledOrder } = await adminClient
        .from('orders')
        .update({ status: 'cancelled' })
        .eq('id', order_id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle()

      // Stok yang sempat dipotong saat order ini dibuat (Modul 17,
      // decrement_product_stock di kasir-checkout/public-checkout)
      // dikembalikan HANYA kalau update di atas benar-benar mengubah baris
      // ini (bukan notifikasi duplikat/order yang sudah bukan pending).
      if (cancelledOrder) {
        const { data: items } = await adminClient
          .from('order_items')
          .select('product_id, qty')
          .eq('order_id', order_id)
          .not('product_id', 'is', null)

        if (items && items.length > 0) {
          const { error: restoreErr } = await adminClient.rpc('restore_product_stock', { items })
          if (restoreErr) {
            // Gagal restore stok TIDAK BOLEH bikin webhook ini gagal --
            // status order sudah benar (cancelled), ini murni housekeeping
            // stok. Dicatat di log supaya bisa dikoreksi manual kalau perlu.
            console.error('Gagal restore stok untuk order', order_id, ':', restoreErr.message)
          }
        }
      }
    }

    return json({ received: true })
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})
