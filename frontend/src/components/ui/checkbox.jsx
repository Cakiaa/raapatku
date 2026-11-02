import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

export const Checkbox = forwardRef(function Checkbox({ className, label, description, ...props }, ref) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5 text-sm select-none', className)}>
      <input ref={ref} type="checkbox" className="mt-0.5 size-4 shrink-0 rounded border-line accent-cobalt-600" {...props} />
      <span>
        <span className="text-text">{label}</span>
        {description && <span className="block text-xs text-muted">{description}</span>}
      </span>
    </label>
  )
})
