// Helper tanggal untuk filter laporan (Modul 13 — Laporan Penjualan &
// Riwayat Pesanan). Semua perhitungan preset ("Hari Ini"/"Kemarin") sengaja
// pakai waktu LOKAL browser (bukan UTC) supaya cocok dengan jam dinding toko
// — baru dikonversi ke ISO saat query ke kolom `orders.created_at`
// (timestamptz) di reportsApi.js.

function startOfLocalDay(date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

function addDays(date, days) {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

// Preset sesuai DoD ARCHITECTURE.md §6 Modul 13: "hari ini/kemarin/custom
// range". `end` selalu exclusive (awal hari berikutnya) supaya query
// `.lt('created_at', end)` otomatis mencakup seluruh hari tanpa perlu tau
// jam transaksi terakhir.
export function getPresetRange(preset) {
  const today = startOfLocalDay(new Date())
  if (preset === 'today') {
    return { start: today, end: addDays(today, 1) }
  }
  if (preset === 'yesterday') {
    const y = addDays(today, -1)
    return { start: y, end: today }
  }
  return null
}

// `startDateStr`/`endDateStr` dari <input type="date"> (format "YYYY-MM-DD"),
// endDateStr diperlakukan INKLUSIF (tanggal terakhir yang dipilih owner ikut
// terhitung penuh 1 hari).
export function customRangeToDates(startDateStr, endDateStr) {
  if (!startDateStr || !endDateStr) return null
  const start = startOfLocalDay(new Date(`${startDateStr}T00:00:00`))
  const endInclusive = startOfLocalDay(new Date(`${endDateStr}T00:00:00`))
  if (Number.isNaN(start.getTime()) || Number.isNaN(endInclusive.getTime())) return null
  if (endInclusive < start) return null
  return { start, end: addDays(endInclusive, 1) }
}

export function formatDateInput(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// Label rentang yang enak dibaca, dipakai di header Dashboard/Pesanan.
export function formatRangeLabel(range) {
  if (!range) return ''
  const { start, end } = range
  const lastDay = addDays(end, -1)
  const opts = { day: 'numeric', month: 'short', year: 'numeric' }
  const startLabel = start.toLocaleDateString('id-ID', opts)
  const endLabel = lastDay.toLocaleDateString('id-ID', opts)
  return startLabel === endLabel ? startLabel : `${startLabel} — ${endLabel}`
}
