import { Link, useNavigate } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CalendarPlus, MapPin, Users, Video } from 'lucide-react'
import { meetingsApi } from '@/api/meetingsApi'
import { errorMessage } from '@/api/axios'
import { cleanParams, useQueryParams } from '@/hooks/useQueryParams'
import { useReferences } from '@/hooks/useReferences'
import { useAuth } from '@/contexts/AuthContext'
import { PageHeader } from '@/components/ui/page-header'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { SearchInput } from '@/components/ui/search-input'
import { Select } from '@/components/ui/select'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { DateTile } from '@/components/meetings/DateTile'
import { StatusBadge } from '@/components/meetings/StatusBadge'
import { formatTimeRange } from '@/lib/format'
import { cn } from '@/lib/utils'

const WHEN_TABS = [
  { value: 'upcoming', label: 'Mendatang' },
  { value: 'today', label: 'Hari ini' },
  { value: 'past', label: 'Selesai & lampau' },
  { value: 'all', label: 'Semua' },
]

export default function MeetingsPage() {
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const { data: refs } = useReferences()
  const [filters, setFilters] = useQueryParams({ when: 'upcoming', q: '', status: '', category: '', type: '', page: '1' })

  const query = useQuery({
    queryKey: ['meetings', filters],
    queryFn: () => meetingsApi.list(cleanParams({ ...filters, when: filters.when === 'all' ? '' : filters.when })),
    placeholderData: keepPreviousData,
  })
  const rows = query.data?.data ?? []
  const isAdminView = hasPermission('meetings.view_all')

  return (
    <div>
      <PageHeader
        title={isAdminView ? 'Rapat' : 'Rapat saya'}
        description={isAdminView ? 'Semua rapat sekolah.' : 'Rapat yang mengundang atau melibatkan Anda.'}
        actions={
          hasPermission('meetings.create') && (
            <Button asChild>
              <Link to="/meetings/new"><CalendarPlus aria-hidden /> Rapat baru</Link>
            </Button>
          )
        }
      />

      <div className="mb-4 flex gap-1 overflow-x-auto" role="tablist" aria-label="Rentang waktu">
        {WHEN_TABS.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={filters.when === t.value}
            onClick={() => setFilters({ when: t.value })}
            className={cn(
              'shrink-0 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors',
              filters.when === t.value ? 'bg-ink-900 text-white' : 'text-muted hover:bg-surface hover:text-text',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_170px_190px_150px]">
          <SearchInput value={filters.q} onChange={(q) => setFilters({ q })} placeholder="Cari judul, kode, atau agenda" />
          <Select value={filters.status} onChange={(e) => setFilters({ status: e.target.value })} aria-label="Filter status">
            <option value="">Semua status</option>
            {refs?.meeting_statuses?.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
          <Select value={filters.category} onChange={(e) => setFilters({ category: e.target.value })} aria-label="Filter kategori">
            <option value="">Semua kategori</option>
            {refs?.meeting_categories?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </Select>
          <Select value={filters.type} onChange={(e) => setFilters({ type: e.target.value })} aria-label="Filter jenis">
            <option value="">Semua jenis</option>
            {refs?.meeting_types?.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </div>

        {query.isPending ? (
          <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={filters.q || filters.status || filters.category ? 'Tidak ada rapat yang cocok' : 'Belum ada rapat di sini'}
            message={hasPermission('meetings.create') ? 'Jadwalkan rapat baru atau ubah filter.' : 'Rapat yang mengundang Anda akan muncul di sini.'}
            action={hasPermission('meetings.create') && (
              <Button size="sm" variant="outline" onClick={() => navigate('/meetings/new')}>Rapat baru</Button>
            )}
          />
        ) : (
          <>
            <ul className="divide-y divide-line border-t border-line">
              {rows.map((m) => (
                <li key={m.id}>
                  <Link to={`/meetings/${m.id}`} className="flex gap-4 px-5 py-4 hover:bg-paper/60 focus-visible:bg-paper">
                    <DateTile value={m.start_at} timeZone={m.timezone} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-semibold text-text">{m.title}</p>
                        <StatusBadge kind="meeting" value={m.status} />
                      </div>
                      <p className="tabular mt-0.5 text-[13px] text-muted">
                        {formatTimeRange(m.start_at, m.end_at, m.timezone)} <span className="text-subtle">({m.code})</span>
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                        <span className="inline-flex items-center gap-1">
                          {m.type === 'online' ? <Video className="size-3.5" aria-hidden /> : <MapPin className="size-3.5" aria-hidden />}
                          {m.type === 'online' ? 'Online' : m.location ?? '—'}
                        </span>
                        <span>{m.category_label}</span>
                        {m.leader && <span>Pimpinan: {m.leader}</span>}
                        {isAdminView && (
                          <span className="tabular inline-flex items-center gap-1">
                            <Users className="size-3.5" aria-hidden /> {m.participants_count} peserta
                            {['ongoing', 'completed'].includes(m.status) && `, ${m.attended_count} hadir`}
                          </span>
                        )}
                      </div>
                    </div>
                    {m.my_participation && (
                      <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
                        <StatusBadge kind="confirmation" value={m.my_participation.confirmation_status} />
                        {m.my_participation.attendance_status && m.my_participation.attendance_status !== 'not_checked_in' && (
                          <StatusBadge kind="attendance" value={m.my_participation.attendance_status} />
                        )}
                      </div>
                    )}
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
