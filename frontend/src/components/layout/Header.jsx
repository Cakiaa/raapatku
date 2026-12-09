import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Menu, Search } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { appInfoApi } from '@/api/appInfoApi'
import { NotificationBell } from './NotificationBell'
import { UserMenu } from './UserMenu'

/** Kartu kop aplikasi bergaya portal kegiatan: logo · garis biru · nama sistem, lalu pencarian & menu. */
export function Header({ onOpenMobile }) {
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const [q, setQ] = useState('')
  const canSearch = hasPermission('meetings.view_assigned')
  const { data: info } = useQuery({ queryKey: ['app-info'], queryFn: appInfoApi.get, staleTime: Infinity, retry: false })

  return (
    <header className="sticky top-3 z-30 flex h-[4.5rem] items-center gap-3 rounded-2xl bg-surface/95 px-3 shadow-[0_10px_30px_-18px_rgb(10_40_80/0.5)] backdrop-blur sm:top-4 sm:px-5 lg:top-5">
      <button type="button" onClick={onOpenMobile} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-paper lg:hidden" aria-label="Buka menu" aria-controls="app-sidebar">
        <Menu className="size-5" />
      </button>

      <img src="/brand/logo-horizontal.png" alt={info?.institution_name ?? 'SMA Muhammadiyah 1 Taman'} className="h-9 w-auto shrink-0 sm:h-11" />
      <div className="hidden h-10 w-[3px] shrink-0 rounded-full bg-portal-600 xl:block" aria-hidden />
      <div className="hidden min-w-0 xl:block">
        <p className="text-[13px] leading-tight font-semibold tracking-wide text-text uppercase">Sistem Rapat</p>
        <p className="truncate text-[15px] leading-tight font-bold text-ink-900">RapatKu SMAMITA</p>
      </div>

      {canSearch && (
        <form
          role="search"
          className="relative ml-auto hidden max-w-sm flex-1 md:block"
          onSubmit={(e) => {
            e.preventDefault()
            navigate(`/meetings?when=all${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`)
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari rapat, kode, atau agenda"
            aria-label="Cari rapat"
            className="h-10 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-sm placeholder:text-subtle focus:border-portal-600 focus:outline-none focus:ring-3 focus:ring-cobalt-100"
          />
        </form>
      )}

      <div className="ml-auto flex items-center gap-1.5 md:ml-2">
        <NotificationBell />
        <span className="mx-1 h-6 w-px bg-line" aria-hidden />
        <UserMenu />
      </div>
    </header>
  )
}
