import { useMemo, useState } from 'react'
import { customRangeToDates, formatDateInput, getPresetRange } from '../lib/dateRange'

// Preset sesuai DoD Modul 13 (ARCHITECTURE.md §6): "hari ini/kemarin/custom
// range". Dipakai bareng oleh AdminDashboard (ringkasan) & AdminPesanan
// (riwayat) supaya kedua tab selalu menampilkan angka untuk rentang yang
// sama persis kalau owner mau cocokkan manual.
export const DATE_PRESETS = [
  { key: 'today', label: 'Hari Ini' },
  { key: 'yesterday', label: 'Kemarin' },
  { key: 'custom', label: 'Custom Range' },
]

export function useDateRangeFilter() {
  const [preset, setPreset] = useState('today')
  const todayStr = formatDateInput(new Date())
  const [customStart, setCustomStart] = useState(todayStr)
  const [customEnd, setCustomEnd] = useState(todayStr)

  // `range` = null berarti input custom belum valid (mis. tanggal akhir
  // sebelum tanggal awal) — komponen pemanggil harus menahan query & tampilkan
  // pesan, bukan query dengan rentang ngawur.
  const range = useMemo(() => {
    if (preset === 'custom') return customRangeToDates(customStart, customEnd)
    return getPresetRange(preset)
  }, [preset, customStart, customEnd])

  return {
    preset,
    setPreset,
    customStart,
    setCustomStart,
    customEnd,
    setCustomEnd,
    range,
    presets: DATE_PRESETS,
  }
}
