import { cn } from '@/lib/utils'

/** Logo sekolah (emblem SMAMITA, PNG transparan). Ukuran mengikuti className (mis. size-10). */
export function BrandMark({ className }) {
  return <img src="/brand/logo-emblem.png" alt="" aria-hidden className={cn('object-contain', className)} draggable={false} />
}
