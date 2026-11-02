import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ListChecks, Plus } from 'lucide-react'
import { followUpsApi } from '@/api/followUpsApi'
import { errorMessage } from '@/api/axios'
import { cleanParams, useQueryParams } from '@/hooks/useQueryParams'
import { useReferences } from '@/hooks/useReferences'
import { useAuth } from '@/contexts/AuthContext'
import { PageHeader } from '@/components/ui/page-header'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { SearchInput } from '@/components/ui/search-input'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { TaskTable } from '@/components/followups/TaskTable'
import { TaskFormDialog } from '@/components/followups/TaskFormDialog'
import { cn } from '@/lib/utils'

export default function FollowUpsPage() {
  const { hasPermission } = useAuth()
  const { data: refs } = useReferences()
  const seeAll = hasPermission('followups.view_all')
  const [filters, setFilters] = useQueryParams({ q: '', status: '', priority: '', overdue: '', mine: '', page: '1' })
  const [creating, setCreating] = useState(false)

  const query = useQuery({
    queryKey: ['follow-ups', filters],
    queryFn: () => followUpsApi.list(cleanParams(filters)),
    placeholderData: keepPreviousData,
  })
  const rows = query.data?.data ?? []
  const sum = query.data?.meta?.summary

  return (
    <div>
      <PageHeader
        title={seeAll && !filters.mine ? 'Tindak lanjut' : 'Tugas saya'}
        description="Tugas hasil keputusan rapat, dengan penanggung jawab dan tenggat."
        actions={query.data?.can_manage && <Button onClick={() => setCreating(true)}><Plus aria-hidden /> Tugas baru</Button>}
      />

      {sum && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Belum dikerjakan', sum.open, { status: 'open', overdue: '' }],
            ['Dalam proses', sum.in_progress, { status: 'in_progress', overdue: '' }],
            ['Selesai', sum.done, { status: 'done', overdue: '' }],
            ['Melewati tenggat', sum.overdue, { overdue: '1', status: '' }],
          ].map(([label, v, patch]) => {
            const active = Object.entries(patch).every(([k, val]) => (filters[k] ?? '') === val)
            return (
              <button key={label} type="button" onClick={() => setFilters(active ? { status: '', overdue: '' } : patch)}
                className={cn('rounded-xl border bg-surface px-4 py-3 text-left transition-colors hover:border-line-strong', active ? 'border-ink-900' : 'border-line')}
                aria-pressed={active}>
                <p className="text-xs text-muted">{label}</p>
                <p className={cn('tabular text-2xl font-bold', label === 'Melewati tenggat' && v > 0 && 'text-danger-600')}>{v}</p>
              </button>
            )
          })}
        </div>
      )}

      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_180px_160px_auto] lg:items-center">
          <SearchInput value={filters.q} onChange={(q) => setFilters({ q })} placeholder="Cari judul tugas" />
          <Select value={filters.status} onChange={(e) => setFilters({ status: e.target.value })} aria-label="Filter status">
            <option value="">Semua status</option>
            {refs?.task_statuses?.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
          <Select value={filters.priority} onChange={(e) => setFilters({ priority: e.target.value })} aria-label="Filter prioritas">
            <option value="">Semua prioritas</option>
            {refs?.task_priorities?.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
          {seeAll && <Checkbox label="Hanya tugas saya" checked={!!filters.mine} onChange={(e) => setFilters({ mine: e.target.checked ? '1' : '' })} />}
        </div>
        {query.isPending ? (
          <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />
        ) : rows.length === 0 ? (
          <EmptyState icon={ListChecks} title="Tidak ada tugas" message="Tugas dibuat dari notulensi yang diterbitkan atau ditambahkan Admin." />
        ) : (
          <>
            <TaskTable tasks={rows} />
            <Pagination meta={query.data.meta} onPageChange={(page) => setFilters({ page }, { resetPage: false })} />
          </>
        )}
      </Card>

      <TaskFormDialog open={creating} onOpenChange={setCreating} />
    </div>
  )
}
