import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

export const Input = forwardRef(function Input({ className, invalid, ...props }, ref) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        'h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-text placeholder:text-subtle',
        'transition-colors focus:border-cobalt-600 focus:outline-none focus:ring-3 focus:ring-cobalt-100',
        'disabled:cursor-not-allowed disabled:bg-paper disabled:text-subtle',
        invalid && 'border-danger-600 focus:border-danger-600 focus:ring-danger-50',
        className,
      )}
      {...props}
    />
  )
})
