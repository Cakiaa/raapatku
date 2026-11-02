import { cva } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap', {
  variants: {
    tone: {
      neutral: 'bg-paper text-muted ring-1 ring-line ring-inset',
      info: 'bg-cobalt-50 text-cobalt-700',
      ok: 'bg-ok-50 text-ok-600',
      warn: 'bg-warn-50 text-warn-600',
      danger: 'bg-danger-50 text-danger-600',
      seal: 'bg-seal-50 text-seal-700',
      ink: 'bg-ink-900 text-white',
    },
  },
  defaultVariants: { tone: 'neutral' },
})

export function Badge({ className, tone, ...props }) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />
}
