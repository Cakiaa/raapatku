import { formatNumber } from '@/lib/format'
import { EmptyState } from '@/components/ui/states'

/**
 * Batang proporsi per status. `options` berasal dari /references (label backend),
 * `colors` memetakan nilai status ke warna token.
 */
export function StatusBreakdown({ counts = {}, options = [], colors = {}, emptyTitle, emptyMessage }) {
  const rows = options.map((o) => ({ ...o, total: Number(counts[o.value] ?? 0) })).filter((r) => r.total > 0)
  const sum = rows.reduce((acc, r) => acc + r.total, 0)

  if (!sum) return <EmptyState compact title={emptyTitle} message={emptyMessage} />

  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-paper" aria-hidden>
        {rows.map((r) => (
          <span key={r.value} style={{ width: `${(r.total / sum) * 100}%`, background: colors[r.value] ?? '#8593ab' }} />
        ))}
      </div>
      <ul className="mt-4 space-y-2">
        {rows.map((r) => (
          <li key={r.value} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: colors[r.value] ?? '#8593ab' }} aria-hidden />
            <span className="flex-1 text-muted">{r.label}</span>
            <span className="tabular font-semibold">{formatNumber(r.total)}</span>
            <span className="tabular w-11 text-right text-xs text-subtle">{Math.round((r.total / sum) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
