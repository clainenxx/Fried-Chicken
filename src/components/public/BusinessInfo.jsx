const INFO = [
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />
      </svg>
    ),
    title: 'Jam Buka',
    desc: 'Setiap hari, 10.00 – 21.00',
  },
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" />
      </svg>
    ),
    title: 'Lokasi',
    desc: 'Ambil langsung di toko, dekat pusat kota',
  },
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.362 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.338 1.85.573 2.81.7A2 2 0 0 1 22 16.92" />
      </svg>
    ),
    title: 'Pesan & Tanya',
    desc: 'Chat WhatsApp untuk info & bantuan',
  },
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m9 12 2 2 4-4" /><path d="M12 3c-1.2 0-2.4.6-3 1.6A3.5 3.5 0 0 0 4.6 9c-1 .6-1.6 1.8-1.6 3s.6 2.4 1.6 3A3.5 3.5 0 0 0 9 19.4c.6 1 1.8 1.6 3 1.6s2.4-.6 3-1.6A3.5 3.5 0 0 0 19.4 15c1-.6 1.6-1.8 1.6-3s-.6-2.4-1.6-3A3.5 3.5 0 0 0 15 4.6c-.6-1-1.8-1.6-3-1.6Z" />
      </svg>
    ),
    title: 'Pre-Order Online',
    desc: 'Pesan dulu, tinggal ambil pas sampai',
  },
]

export default function BusinessInfo() {
  return (
    <section className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8">
      <div className="surface-card grid grid-cols-2 gap-3 rounded-2xl p-4 sm:grid-cols-4 sm:gap-4 sm:p-6">
        {INFO.map((item) => (
          <div key={item.title} className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-brand text-white">
              {item.icon}
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm text-ink-900 leading-tight">{item.title}</p>
              <p className="text-xs text-ink-600 leading-snug">{item.desc}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
