import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { logout } from '../../features/auth/authApi'
import { useAuth } from '../../hooks/useAuth'

import AdminDashboard from './AdminDashboard'
import AdminProduk from './AdminProduk'
import AdminBanner from './AdminBanner'
import AdminVoucher from './AdminVoucher'
import AdminKasir from './AdminKasir'
import AdminSetting from './AdminSetting'
import AdminPesanan from './AdminPesanan'

// Ikon inline (bukan library eksternal) supaya tetap ringan — cuma dipakai
// di sidebar admin, jumlahnya sedikit jadi aman untuk SVG inline.
const ICONS = {
  dashboard: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  ),
  produk: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 7 12 3 4 7v10l8 4 8-4z" /><path d="M4 7l8 4 8-4" /><path d="M12 11v10" />
    </svg>
  ),
  banner: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="12" rx="2" /><path d="m3 15 5-4 4 3 5-5 4 3" />
    </svg>
  ),
  voucher: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.5a1.5 1.5 0 0 0 0 3V15a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.5a1.5 1.5 0 0 0 0-3z" />
      <path d="M9.5 7v10" strokeDasharray="2 2" />
    </svg>
  ),
  pesanan: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 2h9l3 3v17H6z" /><path d="M15 2v3h3" /><path d="M9 12h6M9 16h6" />
    </svg>
  ),
  kasir: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="3.2" /><path d="M5 21c0-3.9 3.1-7 7-7s7 3.1 7 7" />
    </svg>
  ),
  setting: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
  logout: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" />
    </svg>
  ),
  menu: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  ),
}

// Semua menu admin disatukan di 1 halaman (/admin) sesuai permintaan owner,
// supaya tidak perlu pindah-pindah URL. Navigasi antar section pakai state
// lokal (tab), bukan route terpisah lagi.
const TABS = [
  { key: 'dashboard', label: 'Dashboard', component: AdminDashboard },
  { key: 'produk', label: 'Produk', component: AdminProduk },
  { key: 'banner', label: 'Banner', component: AdminBanner },
  { key: 'voucher', label: 'Voucher', component: AdminVoucher },
  { key: 'pesanan', label: 'Pesanan', component: AdminPesanan },
  { key: 'kasir', label: 'Akun Kasir', component: AdminKasir },
  { key: 'setting', label: 'Pengaturan', component: AdminSetting },
]

export default function AdminPage() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  async function handleLogout() {
    await logout()
    navigate('/admin/login')
  }

  const activeMeta = TABS.find((t) => t.key === activeTab) ?? TABS[0]
  const ActiveComponent = activeMeta.component

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Topbar khusus mobile: sticky, buka/tutup sidebar */}
      <div className="md:hidden sticky top-0 z-30 glass-nav flex items-center justify-between px-4 py-3">
        <button
          onClick={() => setSidebarOpen((v) => !v)}
          className="flex items-center gap-2 text-sm font-medium text-white"
        >
          <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
            <span className="w-4 h-4 [&>svg]:w-full [&>svg]:h-full">{ICONS.menu}</span>
          </span>
          {activeMeta.label}
        </button>
        <button onClick={handleLogout} className="text-sm font-medium text-white/85 hover:text-white flex items-center gap-1.5">
          <span className="w-4 h-4">{ICONS.logout}</span>
          Keluar
        </button>
      </div>

      {/* Overlay saat sidebar mobile terbuka */}
      {sidebarOpen && (
        <button
          aria-label="Tutup menu"
          onClick={() => setSidebarOpen(false)}
          className="md:hidden fixed inset-0 z-30 bg-ink-900/40 backdrop-blur-[2px]"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`glass-nav md:sticky md:top-0 md:h-screen md:w-64 shrink-0 p-4 flex flex-col gap-1 z-40
          fixed inset-y-0 left-0 w-72 transition-transform duration-300 ease-out
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}
      >
        <div className="flex items-center gap-3 px-1 pb-5 mb-1 border-b border-white/15">
          <div className="w-11 h-11 rounded-xl bg-gradient-brand flex items-center justify-center shadow-lg shadow-black/20 shrink-0">
            <span className="font-display text-lg text-white">🍗</span>
          </div>
          <div className="min-w-0">
            <p className="font-display text-lg text-white leading-tight truncate">AyamKu Admin</p>
            <p className="text-xs text-white/65 mt-0.5 truncate">
              {profile?.full_name} · <span className="capitalize">{profile?.role}</span>
            </p>
          </div>
        </div>

        <nav className="flex flex-col gap-1 flex-1 overflow-y-auto">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => {
                setActiveTab(tab.key)
                setSidebarOpen(false)
              }}
              className={`nav-pill ${activeTab === tab.key ? 'is-active' : ''}`}
            >
              {ICONS[tab.key]}
              {tab.label}
            </button>
          ))}
        </nav>

        <button
          onClick={handleLogout}
          className="nav-pill mt-2 border-t border-white/15 pt-4"
        >
          {ICONS.logout}
          Keluar
        </button>
      </aside>

      {/* Content area */}
      <main className="flex-1 min-w-0 p-4 md:p-8">
        <div key={activeTab} className="admin-panel glass-light rounded-2xl p-4 md:p-7 min-h-[70vh]">
          <ActiveComponent />
        </div>
      </main>
    </div>
  )
}
