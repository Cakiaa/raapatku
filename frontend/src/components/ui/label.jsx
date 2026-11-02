import { cn } from '@/lib/utils'

export function Label({ className, ...props }) {
  return <label className={cn('text-[13px] font-semibold text-text', className)} {...props} />
}

export function FieldError({ id, message }) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="text-[13px] text-danger-600">
      {message}
    </p>
  )
}
