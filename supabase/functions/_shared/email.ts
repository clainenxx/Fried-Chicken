// Shared helper: kirim email pakai Gmail SMTP + App Password.
//
// Kenapa Gmail SMTP, bukan Resend (asumsi awal ARCHITECTURE.md §0.2):
// owner belum punya domain sendiri, dan Resend tanpa domain terverifikasi
// cuma bisa kirim ke alamat email akun Resend-nya sendiri (mode sandbox),
// tidak bisa kirim ke customer sembarang. Gmail SMTP + App Password gratis,
// tidak butuh domain, dan terbukti bisa dipakai dari Supabase Edge Function
// (port 465/TLS resmi didukung — lihat catatan di README/ARCHITECTURE §0.2).
//
// Batasan yang perlu owner tahu: akun Gmail biasa (bukan Google Workspace)
// punya limit kirim ~500 email/hari. Untuk skala 1 toko fried chicken, ini
// jauh lebih dari cukup. Kalau nanti sudah punya domain sendiri, tinggal
// ganti isi function ini ke provider lain (Resend/SES/dst.) tanpa perlu
// ubah kode yang manggil `sendEmail()`.
//
// Env var yang dibutuhkan (Supabase Dashboard -> Edge Functions -> Secrets):
// - SMTP_USERNAME   -> alamat Gmail pengirim, contoh: tokoayamku@gmail.com
// - SMTP_PASSWORD   -> App Password 16 karakter (BUKAN password Gmail biasa),
//                      generate di https://myaccount.google.com/apppasswords
//                      (butuh 2-Step Verification aktif dulu di akun Gmail itu)
// - SMTP_FROM_NAME  -> nama pengirim yang tampil di inbox, contoh: "AyamKu"

import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts'

const SMTP_USERNAME = Deno.env.get('SMTP_USERNAME') ?? ''
const SMTP_PASSWORD = Deno.env.get('SMTP_PASSWORD') ?? ''
const SMTP_FROM_NAME = Deno.env.get('SMTP_FROM_NAME') ?? 'AyamKu'

export async function sendEmail({
  to,
  subject,
  html,
}: {
  to: string
  subject: string
  html: string
}) {
  if (!SMTP_USERNAME || !SMTP_PASSWORD) {
    console.error('SMTP_USERNAME/SMTP_PASSWORD belum diset di Edge Function secrets — email TIDAK dikirim.')
    return { sent: false, reason: 'smtp_not_configured' }
  }

  const client = new SMTPClient({
    connection: {
      hostname: 'smtp.gmail.com',
      port: 465,
      tls: true,
      auth: { username: SMTP_USERNAME, password: SMTP_PASSWORD },
    },
  })

  try {
    await client.send({
      from: `${SMTP_FROM_NAME} <${SMTP_USERNAME}>`,
      to,
      subject,
      html,
      content: 'Email ini butuh HTML viewer untuk tampil dengan benar.',
    })
    return { sent: true }
  } catch (err) {
    // Kegagalan kirim email TIDAK BOLEH menggagalkan proses utama (update
    // status order tetap harus jalan) — makanya di pemanggil, ini dibungkus
    // try/catch terpisah dan cuma di-log, bukan bikin webhook return error.
    console.error('Gagal kirim email:', (err as Error).message)
    return { sent: false, reason: (err as Error).message }
  } finally {
    // client.close() di beberapa versi denomailer tidak selalu mengembalikan
    // Promise (kadang undefined) — kalau langsung dirantai `.catch()`, itu
    // sendiri melempar error baru ("Cannot read properties of undefined
    // (reading 'catch')") yang ketangkep di try/catch pemanggil dan bikin
    // seluruh proses kirim email dianggap gagal, padahal send() sendiri bisa
    // saja sudah sukses. Fix: bungkus close() di try/catch biasa, jangan
    // asumsikan dia selalu Promise.
    try {
      await client.close()
    } catch {
      // Abaikan — gagal menutup koneksi SMTP bukan masalah kritis.
    }
  }
}