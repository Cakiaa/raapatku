import { cn } from '@/lib/utils'

export function Card({ className, ...props }) {
  return <section className={cn('rounded-xl border border-line bg-surface shadow-raised', className)} {...props} />
}

export function CardHeader({ className, title, description, action, children }) {
  return (
    <header className={cn('flex items-start justify-between gap-4 px-5 pt-4 pb-3', className)}>
      <div className="min-w-0">
        {title && <h2 className="text-[15px] font-bold text-text">{title}</h2>}
        {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
        {children}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  )
}

export function CardBody({ className, ...props }) {
  return <div className={cn('px-5 pb-5', className)} {...props} />
}
