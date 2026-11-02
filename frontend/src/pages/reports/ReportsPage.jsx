import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertCircle, FileSpreadsheet, FileText } from 'lucide-react'
import { reportsApi } from '@/api/reportsApi'
import { errorMessage } from '@/api/axios'
import { useQueryParams } from '@/hooks/useQueryParams'
import { useReferences } from '@/hooks/useReferences'
import { useDownload } from '@/hooks/useDownload'
import { useAuth } from '@/contexts/AuthContext'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { Table, TD, TH, THead, TR } from '@/components/ui/table'
import { CategoryAttendanceTable } from '@/components/attendance/CategoryAttendanceTable'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { StatusBadge } from '@/components/meetings/StatusBadge'
import { formatDate, formatMonth, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

function localDate(offsetMonths = 0, end = false) {
  const now = new Date()
  const d = end ? new Date(now.getFullYear(), now.getMonth() + 1 + offsetMonths, 0) : new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const PRESETS = [
  ['Bulan ini', () => [localDate(0), localDate(0, true)]],
  ['3 bulan', () => [localDate(-2), localDate(0, true)]],
  ['Semester', () => [localDate(-5), localDate(0, true)]],
  ['Tahun ini', () => [`${new Date().getFullYear()}-01-01`, `${new Date().getFullYear()}-12-31`]],
]

export default function ReportsPage() {
  const { hasPermission } = useAuth()
  const { data: refs } = useReferences()
  const [f, setF] = useQueryParams({ tab: 'meetings', from: localDate(-2), to: localDate(0, true), category: '' })
  const params = { from: f.from, to: f.to, category: f.category || undefined }
  const valid = f.from && f.to && f.from <= f.to

  return (
    <div>
      <PageHeader title="Laporan" description="Rekapitulasi rapat, kehadiran, dan tindak lanjut. Dihitung langsung dari database." />

      <Card className="mb-6">
        <CardBody className="flex flex-wrap items-end gap-3 pt-4">
          <label className="flex flex-col text-[13px] font-semibold">Dari
            <Input type="date" className="mt-1 w-40" value={f.from} max={f.to} onChange={(e) => setF({ from: e.target.value })} />
          </label>
          <label className="flex flex-col text-[13px] font-semibold">Sampai
            <Input type="date" className="mt-1 w-40" value={f.to} min={f.from} onChange={(e) => setF({ to: e.target.value })} />
          </label>
          <label className="flex flex-col text-[13px] font-semibold">Kategori
            <Select className="mt-1 w-52" value={f.category} onChange={(e) => setF({ category: e.target.value })}>
              <option value="">Semua kategori</option>
              {refs?.meeting_categories?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
          </label>
          <div className="flex flex-wrap gap-1">
            {PRESETS.map(([label, fn]) => {
              const [from, to] = fn()
              return (
                <Button key={label} size="sm" variant={f.from === from && f.to === to ? 'ink' : 'ghost'} onClick={() => setF({ from, to })}>{label}</Button>
              )
            })}
          </div>
        </CardBody>
        {!valid && <p className="px-5 pb-4 text-sm text-danger-600">Tanggal akhir harus sama atau setelah tanggal awal.</p>}
      </Card>

      <Tabs value={f.tab} onValueChange={(tab) => setF({ tab })}>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <TabsList>
            <TabsTrigger value="meetings">Rapat</TabsTrigger>
            <TabsTrigger value="attendance">Kehadiran</TabsTrigger>
            <TabsTrigger value="follow-ups">Tindak lanjut</TabsTrigger>
          </TabsList>
          {hasPermission('reports.export') && valid && <ExportButtons type={f.tab} params={params} />}
        </div>
        {valid && (
          <>
            <TabsContent value="meetings"><MeetingsReport params={params} /></TabsContent>
            <TabsContent value="attendance"><AttendanceReport params={params} /></TabsContent>
            <TabsContent value="follow-ups"><FollowUpsReport params={params} /></TabsContent>
          </>
        )}
      </Tabs>
    </div>
  )
}

function ExportButtons({ type, params }) {
  const { busy, download } = useDownload()
  return (
    <div className="flex gap-2">
      {[['pdf', 'PDF', FileText], ['xlsx', 'Excel', FileSpreadsheet]].map(([fmt, label, Icon]) => (
        <Button key={fmt} variant="outline" size="sm" loading={busy === fmt}
          onClick={() => download(fmt, `/reports/${type}/export`, { ...params, format: fmt }, `laporan-${type}.${fmt}`)}>
          {busy !== fmt && <Icon aria-hidden />} {label}
        </Button>
      ))}
    </div>
  )
}

function useReport(key, fn, params) {
  return useQuery({ queryKey: ['report', key, params], queryFn: () => fn(params), placeholderData: keepPreviousData })
}

function Loading({ q, children }) {
  if (q.isPending) return <div className="space-y-4"><Skeleton className="h-28 rounded-xl" /><Skeleton className="h-80 rounded-xl" /></div>
  if (q.isError) return <Card><ErrorState message={errorMessage(q.error)} onRetry={q.refetch} /></Card>
  return <div className={cn('space-y-6 transition-opacity', q.isFetching && 'opacity-60')}>{children(q.data)}</div>
}

function Kpis({ items }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(([label, value, tone]) => (
        <div key={label} className="rounded-xl border border-line bg-surface px-4 py-3">
          <p className="text-xs text-muted">{label}</p>
          <p className={cn('tabular text-2xl font-bold', tone)}>{value}</p>
        </div>
      ))}
    </div>
  )
}

function MeetingsReport({ params }) {
  const q = useReport('meetings', reportsApi.meetings, params)
  return (
    <Loading q={q}>
      {(d) => (
        <>
          <Kpis items={[
            ['Total rapat', formatNumber(d.total)],
            ['Selesai', d.by_status.completed, 'text-ok-600'],
            ['Terjadwal/berlangsung', d.by_status.scheduled + d.by_status.ongoing],
            ['Dibatalkan', d.by_status.cancelled, d.by_status.cancelled ? 'text-danger-600' : ''],
          ]} />
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Rapat per bulan" />
              <CardBody>
                {Object.keys(d.by_month).length ? (
                  <div className="h-56" role="img" aria-label="Grafik rapat per bulan">
                    <ResponsiveContainer>
                      <BarChart data={Object.entries(d.by_month).map(([m, total]) => ({ m: formatMonth(m), total }))} margin={{ left: -24, right: 4 }}>
                        <CartesianGrid vertical={false} stroke="#dfe5f0" />
                        <XAxis dataKey="m" tickLine={false} axisLine={false} tick={{ fill: '#5a6a85', fontSize: 12 }} />
                        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#8593ab', fontSize: 12 }} />
                        <Tooltip cursor={{ fill: '#f4f6fb' }} contentStyle={{ borderRadius: 10, fontSize: 12 }} formatter={(v) => [v, 'Rapat']} />
                        <Bar dataKey="total" fill="#1b3d8c" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : <EmptyState compact title="Tidak ada rapat pada periode ini" />}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Rapat per kategori" />
              <CardBody>
                <ul className="space-y-2.5">
                  {d.by_category.map((c) => (
                    <li key={c.value} className="text-sm">
                      <div className="flex justify-between"><span>{c.label}</span><span className="tabular font-semibold">{c.total}</span></div>
                      <div className="mt-1 h-1.5 rounded-full bg-paper">
                        <div className="h-full rounded-full bg-cobalt-600" style={{ width: `${d.total ? (c.total / d.total) * 100 : 0}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          </div>
          <Card>
            <CardHeader title="Daftar rapat" description={d.period.label} />
            {d.rows.length ? (
              <Table>
                <THead><tr><TH>Rapat</TH><TH>Status</TH><TH className="text-right">Peserta</TH><TH className="text-right">Kehadiran wajib</TH><TH>Notulensi</TH></tr></THead>
                <tbody>
                  {d.rows.map((r) => (
                    <TR key={r.id}>
                      <TD>
                        <Link to={`/meetings/${r.id}`} className="font-semibold hover:text-cobalt-600 hover:underline">{r.title}</Link>
                        <p className="text-xs text-muted">{r.code}, {formatDate(r.date.slice(0, 10), { weekday: false })} {r.date.slice(11)}, {r.category}</p>
                      </TD>
                      <TD><StatusBadge kind="meeting" value={r.status} /></TD>
                      <TD className="tabular text-right">{r.attended}/{r.participants}</TD>
                      <TD className="tabular text-right">{r.required_rate === null ? '—' : `${r.required_rate}%`}</TD>
                      <TD>{r.minute_status ? <StatusBadge kind="minute" value={r.minute_status} /> : <span className="text-xs text-subtle">Belum dibuat</span>}</TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
            ) : <EmptyState compact title="Tidak ada rapat pada periode ini" />}
          </Card>
        </>
      )}
    </Loading>
  )
}

function AttendanceReport({ params }) {
  const q = useReport('attendance', reportsApi.attendance, params)
  return (
    <Loading q={q}>
      {(d) => (
        <>
          <Kpis items={[
            ['Kehadiran peserta wajib', d.required_rate === null ? '—' : `${d.required_rate}%`],
            ['Rapat dihitung', d.meetings],
            ['Tidak hadir (wajib)', d.absent.length, d.absent.length ? 'text-danger-600' : ''],
            ['Terlambat', d.late.length, d.late.length ? 'text-seal-700' : ''],
          ]} />
          {d.by_position?.length > 0 && (
            <Card>
              <CardHeader title="Kehadiran per kategori" description="Jumlah undangan pada rapat yang sudah berlangsung, dikelompokkan per kategori peserta." />
              <CategoryAttendanceTable rows={d.by_position} />
            </Card>
          )}
          <Card>
            <CardHeader title="Rekap per peserta" description="Diurutkan dari persentase kehadiran wajib terendah. Hanya rapat yang sudah berlangsung." />
            {d.people.length ? (
              <Table>
                <THead><tr><TH>Nama</TH><TH className="text-right">Wajib</TH><TH className="text-right">Hadir</TH><TH className="text-right">Terlambat</TH><TH className="text-right">Izin/sakit</TH><TH className="text-right">Tidak hadir</TH><TH className="text-right">Kehadiran</TH></tr></THead>
                <tbody>
                  {d.people.map((p) => (
                    <TR key={p.user_id}>
                      <TD><p className="font-semibold">{p.name}</p><p className="text-xs text-muted">{[p.position, p.department].filter(Boolean).join(', ')}</p></TD>
                      <TD className="tabular text-right">{p.required}</TD>
                      <TD className="tabular text-right">{p.present}</TD>
                      <TD className="tabular text-right">{p.late}</TD>
                      <TD className="tabular text-right">{p.excused}</TD>
                      <TD className={cn('tabular text-right', p.absent && 'font-semibold text-danger-600')}>{p.absent}</TD>
                      <TD className="tabular text-right font-semibold">{p.required_rate === null ? '—' : `${p.required_rate}%`}</TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
            ) : <EmptyState compact title="Belum ada rapat yang berlangsung pada periode ini" />}
          </Card>
          <div className="grid gap-6 lg:grid-cols-2">
            <OccurrenceList title="Peserta wajib tidak hadir" rows={d.absent} />
            <OccurrenceList title="Peserta terlambat" rows={d.late} showTime />
          </div>
        </>
      )}
    </Loading>
  )
}

function OccurrenceList({ title, rows, showTime }) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody>
        {rows.length ? (
          <ul className="max-h-80 divide-y divide-line overflow-y-auto">
            {rows.map((r, i) => (
              <li key={i} className="flex justify-between gap-3 py-2 text-sm">
                <div className="min-w-0"><p className="truncate font-semibold">{r.name}</p><p className="truncate text-xs text-muted">{r.meeting}</p></div>
                <span className="tabular shrink-0 text-xs text-muted">{formatDate(r.date, { weekday: false })}{showTime && r.checked_in_at && `, ${r.checked_in_at}`}</span>
              </li>
            ))}
          </ul>
        ) : <EmptyState compact title="Tidak ada" />}
      </CardBody>
    </Card>
  )
}

function FollowUpsReport({ params }) {
  const q = useReport('follow-ups', reportsApi.followUps, params)
  return (
    <Loading q={q}>
      {(d) => (
        <>
          <Kpis items={[
            ['Keputusan rapat (terbit)', d.decisions],
            ['Total tugas', d.total],
            ['Belum selesai', d.open_rows.length],
            ['Melewati tenggat', d.overdue, d.overdue ? 'text-danger-600' : ''],
          ]} />
          <Card>
            <CardHeader title="Tugas belum selesai" />
            {d.open_rows.length ? (
              <Table>
                <THead><tr><TH>Tugas</TH><TH>Penanggung jawab</TH><TH>Tenggat</TH><TH>Status</TH><TH className="text-right">Progres</TH></tr></THead>
                <tbody>
                  {d.open_rows.map((t) => (
                    <TR key={t.id}>
                      <TD><p className="font-semibold">{t.title}</p><p className="text-xs text-muted">{t.meeting}</p></TD>
                      <TD>{t.assignee}</TD>
                      <TD className={cn('tabular whitespace-nowrap', t.overdue && 'font-semibold text-danger-600')}>
                        {t.overdue && <AlertCircle className="mr-1 inline size-3.5" aria-label="Terlambat" />}{formatDate(t.due_date, { weekday: false })}
                      </TD>
                      <TD><StatusBadge kind="task" value={t.status} /></TD>
                      <TD className="tabular text-right">{t.progress}%</TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
            ) : <EmptyState compact title="Semua tugas sudah selesai" />}
          </Card>
          <Card>
            <CardHeader title="Notulensi belum disetujui atau diterbitkan" description="Rapat selesai pada periode ini." />
            <CardBody>
              {d.unapproved_minutes.length ? (
                <ul className="divide-y divide-line">
                  {d.unapproved_minutes.map((m) => (
                    <li key={m.meeting_id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <Link to={`/meetings/${m.meeting_id}/minutes`} className="min-w-0 truncate font-semibold hover:text-cobalt-600 hover:underline">{m.title}</Link>
                      {m.status ? <StatusBadge kind="minute" value={m.status} /> : <span className="text-xs text-subtle">Belum dibuat</span>}
                    </li>
                  ))}
                </ul>
              ) : <EmptyState compact title="Semua notulensi sudah terbit" />}
            </CardBody>
          </Card>
        </>
      )}
    </Loading>
  )
}
