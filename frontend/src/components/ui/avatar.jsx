import * as AvatarPrimitive from '@radix-ui/react-avatar'
import { cn } from '@/lib/utils'
import { initials } from '@/lib/format'

export function Avatar({ name, className }) {
  return (
    <AvatarPrimitive.Root
      className={cn('inline-grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-seal-100', className)}
    >
      <AvatarPrimitive.Fallback className="text-[13px] font-bold text-seal-700">{initials(name) || '?'}</AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  )
}
