import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react'
import { Button } from './button'
import { cn } from '@/lib/utils'

export function ErrorState({ title = 'Data gagal dimuat', message, onRetry, className }) {
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-3 px-6 py-10 text-center', className)}>
      <span className="grid size-10 place-items-center rounded-full bg-danger-50 text-danger-600">
        <AlertTriangle className="size-5" aria-hidden />
      </span>
      <div>
        <p className="font-semibold text-text">{title}</p>
        {message && <p className="mt-1 max-w-sm text-sm text-muted">{message}</p>}
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={() => onRetry()}>
          <RefreshCw aria-hidden /> Muat ulang
        </Button>
      )}
    </div>
  )
}

export function EmptyState({ icon: Icon = Inbox, title, message, action, className, compact = false }) {
  return (
    <div className={cn('flex flex-col items-center text-center', compact ? 'gap-2 px-4 py-6' : 'gap-3 px-6 py-10', className)}>
      <span className="grid size-10 place-items-center rounded-full bg-paper text-subtle ring-1 ring-line">
        <Icon className="size-5" aria-hidden />
      </span>
      <div>
        <p className="text-sm font-semibold text-text">{title}</p>
        {message && <p className="mt-1 max-w-xs text-[13px] text-muted">{message}</p>}
      </div>
      {action}
    </div>
  )
}
