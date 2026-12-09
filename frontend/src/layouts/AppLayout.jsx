import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from '@/components/layout/Sidebar'
import { Header } from '@/components/layout/Header'
import { prefs } from '@/lib/utils'

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => prefs.get('sidebar-collapsed', false))
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

  useEffect(() => setMobileOpen(false), [location.pathname])

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      prefs.set('sidebar-collapsed', !c)
      return !c
    })
  }

  return (
    <div className="min-h-dvh bg-linear-to-br from-portal-400 via-portal-500 to-portal-600" style={{ '--sidebar-w': collapsed ? '76px' : '264px' }}>
      <a
        href="#main"
        className="sr-only z-[60] rounded-md bg-surface px-3 py-2 text-sm font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Lewati ke konten
      </a>
      <div className="mx-auto flex max-w-[1480px] flex-col gap-4 p-3 sm:p-4 lg:gap-5 lg:p-5">
        <Header onOpenMobile={() => setMobileOpen(true)} />
        <div className="flex items-start gap-5">
          <Sidebar
            collapsed={collapsed}
            onToggleCollapsed={toggleCollapsed}
            mobileOpen={mobileOpen}
            onCloseMobile={() => setMobileOpen(false)}
          />
          <main id="main" className="min-h-[calc(100dvh-8.5rem)] min-w-0 flex-1 rounded-2xl bg-paper px-4 py-6 shadow-[0_10px_30px_-18px_rgb(10_40_80/0.5)] sm:px-6 lg:px-8 lg:py-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  )
}
