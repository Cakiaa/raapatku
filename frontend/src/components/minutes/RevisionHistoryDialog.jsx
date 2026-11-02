import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { minutesApi } from '@/api/minutesApi'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/meetings/StatusBadge'
import { formatDate, formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'

export function RevisionHistoryDialog({ open, onOpenChange, minuteId }) {
  const [selected, setSelected] = useState(null)
  const query = useQuery({ queryKey: ['minute-revisions', minuteId], queryFn: () => minutesApi.revisions(minuteId), enabled: open })
  const rev = query.data?.find((r) => r.id === selected) ?? query.data?.[0]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" title="Riwayat revisi" description="Salinan isi notulensi pada setiap pengajuan, persetujuan, revisi, dan penerbitan.">
        {query.isPending ? (
          <Skeleton className="h-64" />
        ) : !query.data?.length ? (
          <p className="text-sm text-muted">Belum ada riwayat. Riwayat dibuat saat notulensi pertama kali diajukan.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-[240px_1fr]">
            <ol className="space-y-1.5">
              {query.data.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setSelected(r.id)}
                    className={cn('w-full rounded-lg border px-3 py-2 text-left text-sm', rev?.id === r.id ? 'border-ink-900 bg-paper' : 'border-line hover:bg-paper')}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">Versi {r.version}</span>
                      <StatusBadge kind="minute" value={r.status} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{r.author}, {formatDate(r.created_at, { weekday: false })} {formatTime(r.created_at)}</p>
                    {r.change_note && <p className="mt-0.5 line-clamp-2 text-xs text-subtle">{r.change_note}</p>}
                  </button>
                </li>
              ))}
            </ol>
            {rev && (
              <div className="max-h-[60vh] space-y-4 overflow-y-auto rounded-lg border border-line p-4 text-sm">
                {[['Ringkasan pembahasan', 'discussion_summary'], ['Masalah', 'issues'], ['Usulan', 'proposals'], ['Kesimpulan', 'conclusion']].map(([label, k]) => (
                  <div key={k}>
                    <p className="text-xs font-semibold text-muted">{label}</p>
                    <p className="whitespace-pre-line">{rev.snapshot?.[k] || '—'}</p>
                  </div>
                ))}
                <div>
                  <p className="text-xs font-semibold text-muted">Keputusan</p>
                  <ol className="list-decimal pl-5">{rev.snapshot?.decisions?.map((d) => <li key={d.sequence}>{d.title}</li>)}</ol>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
