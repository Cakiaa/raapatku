import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ScrollText } from 'lucide-react'
import { http } from '@/api/axios'
import { errorMessage } from '@/api/axios'
import { cleanParams, useQueryParams } from '@/hooks/useQueryParams'
import { PageHeader } from '@/components/ui/page-header'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { SearchInput } from '@/components/ui/search-input'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { formatDate, formatTime } from '@/lib/format'

const GROUPS = [
  ['', 'Semua aktivitas'], ['auth', 'Login & logout'], ['meeting', 'Rapat'], ['attendance', 'Absensi'],
  ['invitation', 'Undangan'], ['minute', 'Notulensi'], ['follow_up', 'Tindak lanjut'], ['user', 'Pengguna'],
]

function Values({ label, values }) {
  if (!values || !Object.keys(values).length) return null
  return (
    <p className="text-xs text-muted">
      <span className="font-semibold">{label}:</span>{' '}
      {Object.entries(values).map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ')}
    </p>
  )
}

export default function AuditLogPage() {
  const [f, setF] = useQueryParams({ action: '', q: '', from: '', to: '', page: '1' })
  const q = useQuery({
    queryKey: ['audit-logs', f],
    queryFn: () => http.get('/audit-logs', { params: cleanParams(f) }).then((r) => r.data),
    placeholderData: keepPreviousData,
  })

  return (
    <div>
      <PageHeader title="Audit log" description="Jejak aksi penting: siapa melakukan apa, kapan, dan dari alamat mana." />
      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_200px_160px_160px]">
          <SearchInput value={f.q} onChange={(v) => setF({ q: v })} placeholder="Cari nama pengguna" />
          <Select value={f.action} onChange={(e) => setF({ action: e.target.value })} aria-label="Jenis aktivitas">
            {GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
          <Input type="date" value={f.from} onChange={(e) => setF({ from: e.target.value })} aria-label="Dari tanggal" />
          <Input type="date" value={f.to} onChange={(e) => setF({ to: e.target.value })} aria-label="Sampai tanggal" />
        </div>
        {q.isPending ? (
          <div className="space-y-3 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : q.isError ? (
          <ErrorState message={errorMessage(q.error)} onRetry={q.refetch} />
        ) : q.data.data.length === 0 ? (
          <EmptyState icon={ScrollText} title="Tidak ada aktivitas" />
        ) : (
          <>
            <ul className="divide-y divide-line border-t border-line">
              {q.data.data.map((l) => (
                <li key={l.id} className="grid gap-1 px-5 py-3 sm:grid-cols-[150px_1fr]">
                  <span className="tabular text-xs text-muted">{formatDate(l.created_at, { weekday: false })}<br />{formatTime(l.created_at)}</span>
                  <div className="min-w-0">
                    <p className="text-sm"><span className="font-semibold">{l.user}</span> <code className="rounded bg-paper px-1.5 py-0.5 text-xs">{l.action}</code> {l.subject && <span className="text-xs text-muted">{l.subject}</span>}</p>
                    <Values label="Sebelum" values={l.old_values} />
                    <Values label="Sesudah" values={l.new_values} />
                    {l.ip_address && <p className="text-[11px] text-subtle">IP {l.ip_address}</p>}
                  </div>
                </li>
              ))}
            </ul>
            <Pagination meta={q.data.meta} onPageChange={(page) => setF({ page }, { resetPage: false })} />
          </>
        )}
      </Card>
    </div>
  )
}
