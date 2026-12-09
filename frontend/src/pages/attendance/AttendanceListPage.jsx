import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ClipboardCheck, ClipboardList, Printer } from 'lucide-react'
import { meetingsApi } from '@/api/meetingsApi'
import { errorMessage } from '@/api/axios'
import { cleanParams, useQueryParams } from '@/hooks/useQueryParams'
import { PageHeader } from '@/components/ui/page-header'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SearchInput } from '@/components/ui/search-input'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { DateTile } from '@/components/meetings/DateTile'
import { StatusBadge } from '@/components/meetings/StatusBadge'
import { formatTimeRange } from '@/lib/format'
import { cn } from '@/lib/utils'

const WHEN_TABS = [
  { value: 'all', label: 'Semua' },
  { value: 'today', label: 'Hari ini' },
  { value: 'upcoming', label: 'Mendatang' },
  { value: 'past', label: 'Selesai & lampau' },
]

/** "2026-11" → rentang tanggal bulan itu (filter from/to API rapat). */
function monthRange(month) {
  if (!/^\d{4}-\d{2}$/.test(month)) return {}
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` }
}

/**
 * Menu Daftar hadir: semua rapat beserta rekap kehadiran, dengan pintasan ke daftar hadir siap cetak
 * (termasuk tanda tangan digital peserta) dan ke tab Absensi untuk koreksi kehadiran.
 */
export default function AttendanceListPage() {
  const [filters, setFilters] = useQueryParams({ when: 'all', q: '', month: '', page: '1' })

  const query = useQuery({
    queryKey: ['attendance-list', filters],
    queryFn: () =>
      meetingsApi.list(
        cleanParams({ q: filters.q, page: filters.page, when: filters.when === 'all' ? '' : filters.when, ...monthRange(filters.month) }),
      ),
    placeholderData: keepPreviousData,
  })
  const rows = (query.data?.data ?? []).filter((m) => m.status !== 'draft')
  const filtered = Boolean(filters.q || filters.month || filters.when !== 'all')

  return (
    <div>
      <PageHeader title="Daftar hadir" description="Rekap kehadiran per rapat. Buka daftar hadir untuk melihat tanda tangan peserta dan mencetaknya." />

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
        <div className="grid gap-3 p-4 sm:grid-cols-[1fr_200px]">
          <SearchInput value={filters.q} onChange={(q) => setFilters({ q })} placeholder="Cari judul, kode, atau agenda" />
          <Input type="month" value={filters.month} onChange={(e) => setFilters({ month: e.target.value })} aria-label="Filter bulan" />
        </div>

        {query.isPending ? (
          <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={filtered ? 'Tidak ada rapat yang cocok' : 'Belum ada rapat'}
            message={filtered ? 'Ubah pencarian atau filter bulan.' : 'Daftar hadir muncul setelah rapat diterbitkan.'}
          />
        ) : (
          <>
            <ul className="divide-y divide-line border-t border-line">
              {rows.map((m) => (
                <AttendanceRow key={m.id} meeting={m} />
              ))}
            </ul>
            <Pagination meta={query.data.meta} onPageChange={(page) => setFilters({ page }, { resetPage: false })} />
          </>
        )}
      </Card>
    </div>
  )
}

function AttendanceRow({ meeting: m }) {
  const total = m.participants_count ?? 0
  const attended = m.attended_count ?? 0
  const rate = total ? Math.round((attended / total) * 100) : 0
  const started = ['ongoing', 'completed'].includes(m.status) || attended > 0

  return (
    <li className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 gap-4">
        <DateTile value={m.start_at} timeZone={m.timezone} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/meetings/${m.id}?tab=attendance`} className="truncate font-semibold text-text hover:underline">{m.title}</Link>
            <StatusBadge kind="meeting" value={m.status} />
          </div>
          <p className="tabular mt-0.5 text-[13px] text-muted">
            {formatTimeRange(m.start_at, m.end_at, m.timezone)} <span className="text-subtle">({m.code})</span>
          </p>
          <div className="mt-2 flex items-center gap-3">
            <div
              className="h-1.5 w-32 overflow-hidden rounded-full bg-line"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={attended}
              aria-label="Kehadiran"
            >
              <div className="h-full rounded-full bg-ok-600" style={{ width: `${rate}%` }} />
            </div>
            <span className="tabular text-xs text-muted">
              {started ? `${attended} dari ${total} hadir (${rate}%)` : `${total} peserta · belum dimulai`}
            </span>
          </div>
        </div>
      </div>
      <div className="flex shrink-0 gap-2 sm:flex-col sm:items-stretch lg:flex-row">
        <Button size="sm" asChild>
          <Link to={`/meetings/${m.id}/daftar-hadir`} state={{ from: '/daftar-hadir' }}><Printer aria-hidden /> Daftar hadir</Link>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link to={`/meetings/${m.id}?tab=attendance`}><ClipboardCheck aria-hidden /> Kelola absensi</Link>
        </Button>
      </div>
    </li>
  )
}
