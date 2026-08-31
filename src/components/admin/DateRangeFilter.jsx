import { formatRangeLabel } from '../../lib/dateRange'

// `filter` = hasil dari useDateRangeFilter() — komponen ini murni presentational,
// state-nya dipegang di komponen pemanggil (AdminDashboard/AdminPesanan) supaya
// tiap tab bebas punya rentang tanggal sendiri-sendiri.
export default function DateRangeFilter({ filter }) {
  const { preset, setPreset, customStart, setCustomStart, customEnd, setCustomEnd, presets, range } = filter

  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-center gap-2">
        {presets.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setPreset(p.key)}
            className={`filter-chip ${preset === p.key ? 'is-active' : ''}`}
          >
            {p.label}
          </button>
        ))}

        {preset === 'custom' && (
          // flex-col di mobile (2 input ditumpuk) supaya tidak pernah lebih
          // lebar dari layar; baru jadi 1 baris mulai breakpoint sm.
          // Class "date-compact" (index.css) -- BUKAN utility Tailwind --
          // sengaja dipakai di sini, bukan `!w-auto` Tailwind, karena
          // `.field-input` (juga plain CSS, ditulis setelah
          // `@import "tailwindcss"`) menang dari utility Tailwind mana pun di
          // cascade layer, termasuk yang dikasih modifier "!important" --
          // width:100% miliknya tetap kepakai walau sudah dicoba di-override
          // pakai `!w-auto` (root cause bug "tembus ke kanan" di HP).
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <input
              type="date"
              value={customStart}
              max={customEnd}
              onChange={(e) => setCustomStart(e.target.value)}
              className="field-input date-compact text-sm"
            />
            <span className="text-ink-600 text-sm text-center sm:text-left">s/d</span>
            <input
              type="date"
              value={customEnd}
              min={customStart}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="field-input date-compact text-sm"
            />
          </div>
        )}
      </div>

      {range ? (
        <p className="text-xs text-ink-600 mt-2">Menampilkan data: {formatRangeLabel(range)}</p>
      ) : (
        <p className="text-xs text-brand-red-600 mt-2">
          Rentang tanggal tidak valid — pastikan tanggal akhir sama atau setelah tanggal awal.
        </p>
      )}
    </div>
  )
}
