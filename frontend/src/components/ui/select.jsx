import { forwardRef } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Select native bergaya — paling andal di ponsel & aksesibel. */
export const Select = forwardRef(function Select({ className, invalid, children, ...props }, ref) {
  return (
    <div className={cn('relative', className)}>
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          'h-10 w-full appearance-none rounded-lg border border-line bg-surface pr-9 pl-3 text-sm text-text',
          'focus:border-cobalt-600 focus:outline-none focus:ring-3 focus:ring-cobalt-100 disabled:bg-paper disabled:text-subtle',
          invalid && 'border-danger-600',
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-subtle" aria-hidden />
    </div>
  )
})
