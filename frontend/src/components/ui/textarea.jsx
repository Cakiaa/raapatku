import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

export const Textarea = forwardRef(function Textarea({ className, invalid, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm leading-6 text-text placeholder:text-subtle',
        'transition-colors focus:border-cobalt-600 focus:outline-none focus:ring-3 focus:ring-cobalt-100',
        'disabled:cursor-not-allowed disabled:bg-paper',
        invalid && 'border-danger-600 focus:border-danger-600 focus:ring-danger-50',
        className,
      )}
      {...props}
    />
  )
})
