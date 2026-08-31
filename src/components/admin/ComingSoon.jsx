// Panel placeholder yang dipakai tab admin yang modulnya belum dikerjakan
// (Dashboard/Pesanan = Modul 13, Setting = Modul 11, Voucher = Modul 8).
// Sengaja dipisah jadi komponen kecil supaya semua placeholder konsisten
// secara visual — begitu modulnya dikerjakan, tinggal ganti isi tab terkait
// tanpa menyentuh komponen ini.
export default function ComingSoon({ icon, title, description, moduleLabel }) {
  return (
    <div className="max-w-2xl">
      <div className="flex items-center gap-3 mb-6">
        <span className="stat-icon shrink-0 p-2">{icon}</span>
        <h1 className="font-display text-2xl text-ink-900">{title}</h1>
      </div>

      <div className="surface-card rounded-2xl p-6 md:p-8 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-brand-yellow-400/25 flex items-center justify-center mb-4 p-3.5 text-brand-red-600 animate-float-slow">
          {icon}
        </div>
        <p className="text-ink-900 font-medium mb-1.5">{description}</p>
        <p className="text-ink-600 text-sm">
          Fitur ini sedang disiapkan
          {moduleLabel ? <> — <span className="font-medium">{moduleLabel}</span></> : null}.
        </p>
        <span className="badge-status badge-status--off mt-4 inline-flex">Belum tersedia</span>
      </div>
    </div>
  )
}
