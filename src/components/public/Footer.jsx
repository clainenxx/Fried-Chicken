export default function Footer() {
  const year = new Date().getFullYear()
  return (
    <footer id="kontak" className="mt-8">
      <div className="mx-auto max-w-6xl px-4 pb-8 sm:px-6">
        <div className="glass rounded-3xl p-6 sm:p-10">
          <div className="grid gap-8 sm:grid-cols-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15 text-lg">🍗</span>
                <span className="font-display text-lg text-white">AyamKu</span>
              </div>
              <p className="mt-3 text-sm text-white/75 leading-relaxed">
                Ayam goreng krispi, pesan online atau langsung di toko. Fresh, cepat, dan pas di kantong.
              </p>
            </div>

            <div>
              <p className="font-display text-sm text-white mb-3">Kontak</p>
              <ul className="space-y-2 text-sm text-white/75">
                <li>WhatsApp: 0812-0000-0000</li>
                <li>Email: halo@ayamku.id</li>
                <li>Buka setiap hari 10.00 – 21.00</li>
              </ul>
            </div>

            <div>
              <p className="font-display text-sm text-white mb-3">Jelajahi</p>
              <ul className="space-y-2 text-sm text-white/75">
                <li><a href="#beranda" className="hover:text-white transition-colors">Beranda</a></li>
                <li><a href="#menu" className="hover:text-white transition-colors">Menu</a></li>
                <li><a href="#tentang" className="hover:text-white transition-colors">Tentang Kami</a></li>
              </ul>
            </div>
          </div>

          <div className="mt-8 border-t border-white/15 pt-5 text-center text-xs text-white/60">
            © {year} AyamKu. Semua hak cipta dilindungi.
          </div>
        </div>
      </div>
    </footer>
  )
}
