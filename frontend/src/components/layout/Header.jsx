import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Menu, Search } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { NotificationBell } from './NotificationBell'
import { UserMenu } from './UserMenu'

export function Header({ onOpenMobile }) {
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const [q, setQ] = useState('')
  const canSearch = hasPermission('meetings.view_assigned')

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b-2 border-seal-600 bg-surface/95 px-4 backdrop-blur sm:px-6">
      <button type="button" onClick={onOpenMobile} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-paper lg:hidden" aria-label="Buka menu" aria-controls="app-sidebar">
        <Menu className="size-5" />
      </button>

      {canSearch && (
        <form
          role="search"
          className="relative hidden max-w-md flex-1 sm:block"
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
            className="h-9 w-full rounded-lg border border-transparent bg-paper pr-3 pl-9 text-sm placeholder:text-subtle focus:border-cobalt-600 focus:bg-surface focus:outline-none"
          />
        </form>
      )}

      <div className="ml-auto flex items-center gap-1.5">
        <NotificationBell />
        <span className="mx-1 h-6 w-px bg-line" aria-hidden />
        <UserMenu />
      </div>
    </header>
  )
}
