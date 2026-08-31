export default function AboutUs() {
  return (
    <section id="tentang" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <div className="glass-light grid gap-8 rounded-3xl p-6 sm:p-10 md:grid-cols-2 md:items-center md:gap-12">
        <div className="order-2 md:order-1">
          <span className="inline-block rounded-full bg-brand-yellow-400/40 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-brand-red-700">
            Tentang Kami
          </span>
          <h2 className="mt-3 font-display text-2xl text-ink-900 sm:text-3xl">
            Ayam goreng krispi, digoreng fresh setiap hari
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-600 sm:text-base">
            AyamKu menyajikan ayam goreng krispi dengan bumbu rumahan, tersedia rasa
            Original dan Pedas. Setiap potong digoreng saat dipesan supaya selalu
            renyah di luar dan juicy di dalam. Pesan online lebih dulu, atau langsung
            datang dan pesan di kasir — tinggal pilih yang paling praktis buat kamu.
          </p>
          <div className="mt-6 grid grid-cols-3 gap-4">
            <div>
              <p className="font-display text-xl text-brand-red-600 sm:text-2xl">100%</p>
              <p className="text-xs text-ink-600">Digoreng Fresh</p>
            </div>
            <div>
              <p className="font-display text-xl text-brand-red-600 sm:text-2xl">2</p>
              <p className="text-xs text-ink-600">Pilihan Rasa</p>
            </div>
            <div>
              <p className="font-display text-xl text-brand-red-600 sm:text-2xl">10&nbsp;Mnt</p>
              <p className="text-xs text-ink-600">Rata-rata Siap</p>
            </div>
          </div>
        </div>
        <div className="order-1 md:order-2">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-gradient-brand shadow-lg">
            <img
              src="/src/assets/hero.png"
              alt="Ayam goreng krispi AyamKu"
              className="h-full w-full object-contain p-6 drop-shadow-xl"
            />
          </div>
        </div>
      </div>
    </section>
  )
}
