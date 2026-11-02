import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { FilePlus2, FileText } from 'lucide-react'
import { minutesApi } from '@/api/minutesApi'
import { errorMessage } from '@/api/axios'
import { cleanParams, useQueryParams } from '@/hooks/useQueryParams'
import { useReferences } from '@/hooks/useReferences'
import { useAuth } from '@/contexts/AuthContext'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { SearchInput } from '@/components/ui/search-input'
import { Select } from '@/components/ui/select'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/meetings/StatusBadge'
import { formatDate, formatRelative } from '@/lib/format'
import { cn } from '@/lib/utils'

export default function MinutesPage() {
  const { hasPermission } = useAuth()
  const { data: refs } = useReferences()
  const [filters, setFilters] = useQueryParams({ action: '', status: '', q: '', page: '1' })
  const query = useQuery({
    queryKey: ['minutes', filters],
    queryFn: () => minutesApi.list(cleanParams(filters)),
    placeholderData: keepPreviousData,
  })
  const rows = query.data?.data ?? []
  const missing = query.data?.missing ?? []

  return (
    <div>
      <PageHeader title="Notulensi" description="Catatan, keputusan, dan persetujuan hasil rapat." />

      {missing.length > 0 && (
        <Card className="mb-6 border-seal-600/30">
          <CardHeader title="Rapat selesai tanpa notulensi" description="Mulai notulensi agar keputusan rapat tercatat." />
          <CardBody>
            <ul className="divide-y divide-line">
              {missing.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{m.title}</p>
                    <p className="text-xs text-muted">{m.code}, {formatDate(m.start_at, { timeZone: m.timezone, weekday: false })}</p>
                  </div>
                  <Button asChild size="sm" variant="outline"><Link to={`/meetings/${m.id}/minutes`}><FilePlus2 aria-hidden /> Tulis</Link></Button>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      <div className="mb-4 flex gap-1" role="tablist" aria-label="Tampilan">
        {[['', 'Semua'], ['1', 'Perlu tindakan saya']].map(([value, label]) => (
          <button key={label} role="tab" aria-selected={filters.action === value} onClick={() => setFilters({ action: value })}
            className={cn('rounded-lg px-3.5 py-1.5 text-sm font-semibold', filters.action === value ? 'bg-ink-900 text-white' : 'text-muted hover:bg-surface')}>
            {label}
          </button>
        ))}
      </div>

      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-[1fr_220px]">
          <SearchInput value={filters.q} onChange={(q) => setFilters({ q })} placeholder="Cari judul atau kode rapat" />
          {hasPermission('minutes.view') && (
            <Select value={filters.status} onChange={(e) => setFilters({ status: e.target.value })} aria-label="Filter status">
              <option value="">Semua status</option>
              {refs?.minute_statuses?.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </Select>
          )}
        </div>
        {query.isPending ? (
          <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />
        ) : rows.length === 0 ? (
          <EmptyState icon={FileText} title={filters.action ? 'Tidak ada notulensi yang menunggu Anda' : 'Belum ada notulensi'}
            message={hasPermission('minutes.view') ? undefined : 'Notulensi tampil di sini setelah diterbitkan.'} />
        ) : (
          <>
            <ul className="divide-y divide-line border-t border-line">
              {rows.map((m) => (
                <li key={m.id}>
                  <Link to={`/meetings/${m.meeting.id}/minutes`} className="flex flex-wrap items-center gap-3 px-5 py-3.5 hover:bg-paper/60">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{m.meeting.title}</p>
                      <p className="text-xs text-muted">
                        {m.meeting.code}, rapat {formatDate(m.meeting.start_at, { timeZone: m.meeting.timezone, weekday: false })}
                        {m.minute_taker && `, notulis ${m.minute_taker}`}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <StatusBadge kind="minute" value={m.status} />
                      <span className="text-xs text-subtle">diubah {formatRelative(m.updated_at)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            <Pagination meta={query.data.meta} onPageChange={(page) => setFilters({ page }, { resetPage: false })} />
          </>
        )}
      </Card>
    </div>
  )
}
