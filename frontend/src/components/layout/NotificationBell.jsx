import { Bell, BellOff } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications } from '@/hooks/useNotifications'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { formatRelative } from '@/lib/format'
import { cn } from '@/lib/utils'

export function NotificationBell() {
  const navigate = useNavigate()
  const { data, isPending, isError, refetch } = useNotifications()
  const markRead = useMarkNotificationRead()
  const markAll = useMarkAllNotificationsRead()
  const unread = data?.meta?.unread_count ?? 0
  const items = data?.data ?? []

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="relative grid size-9 place-items-center rounded-lg text-muted hover:bg-paper hover:text-text data-[state=open]:bg-paper"
        aria-label={unread ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'}
      >
        <Bell className="size-[18px]" />
        {unread > 0 && (
          <span className="tabular absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-seal-600 px-1 text-[10px] leading-4 font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="text-sm font-bold">Notifikasi</p>
          {unread > 0 && (
            <button
              type="button"
              className="text-xs font-semibold text-cobalt-600 hover:underline disabled:opacity-50"
              onClick={(e) => {
                e.preventDefault()
                markAll.mutate()
              }}
              disabled={markAll.isPending}
            >
              Tandai semua dibaca
            </button>
          )}
        </div>
        <div className="max-h-96 overflow-y-auto p-1.5">
          {isPending && (
            <div className="space-y-2 p-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          )}
          {isError && (
            <div className="p-4 text-center text-sm text-muted">
              Notifikasi gagal dimuat.{' '}
              <button type="button" className="font-semibold text-cobalt-600 hover:underline" onClick={() => refetch()}>
                Coba lagi
              </button>
            </div>
          )}
          {!isPending && !isError && items.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <BellOff className="size-5 text-subtle" aria-hidden />
              <p className="text-sm text-muted">Belum ada notifikasi.</p>
            </div>
          )}
          {items.map((n) => (
            <DropdownMenuItem
              key={n.id}
              className="items-start"
              onSelect={() => {
                if (!n.read_at) markRead.mutate(n.id)
                if (n.data?.url) navigate(n.data.url)
              }}
            >
              <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : 'bg-seal-600')} aria-hidden />
              <span className="min-w-0">
                <span className={cn('block text-sm', !n.read_at && 'font-semibold')}>{n.data?.title ?? 'Notifikasi'}</span>
                {n.data?.body && <span className="mt-0.5 block text-xs text-muted">{n.data.body}</span>}
                <span className="mt-1 block text-[11px] text-subtle">{formatRelative(n.created_at)}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
