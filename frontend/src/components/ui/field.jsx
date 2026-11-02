import { useId, cloneElement, isValidElement } from 'react'
import { FieldError, Label } from './label'
import { cn } from '@/lib/utils'

/** Label + kontrol + bantuan + pesan error, dengan id & aria terpasang otomatis. */
/**
 * `id` opsional: wajib diisi bila anak bukan kontrol langsung (mis. <Controller>),
 * lalu teruskan id yang sama ke kontrol di dalamnya agar label tetap terhubung.
 */
export function Field({ id: forcedId, label, hint, error, required, className, children }) {
  const autoId = useId()
  const id = forcedId ?? autoId
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const control = isValidElement(children)
    ? cloneElement(children, {
        id: children.props.id ?? id,
        invalid: !!error || undefined,
        'aria-describedby': [error && errorId, hint && hintId].filter(Boolean).join(' ') || undefined,
      })
    : children

  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <Label htmlFor={forcedId ?? (isValidElement(children) ? (children.props.id ?? id) : undefined)}>
          {label}
          {required && <span className="text-danger-600"> *</span>}
        </Label>
      )}
      {control}
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      <FieldError id={errorId} message={error} />
    </div>
  )
}
