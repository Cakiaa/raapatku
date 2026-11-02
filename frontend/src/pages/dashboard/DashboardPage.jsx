import { Link, useNavigate } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { useDashboard } from '@/hooks/useDashboard'
import { useReferences } from '@/hooks/useReferences'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { Badge } from '@/components/ui/badge'
import { errorMessage } from '@/api/axios'
import { formatDate, formatTime } from '@/lib/format'
import { StatGroups } from '@/components/dashboard/StatGroups'
import { UpcomingMeetings } from '@/components/dashboard/UpcomingMeetings'
import { StatusBreakdown } from '@/components/dashboard/StatusBreakdown'
import { DashboardSkeleton } from '@/components/dashboard/DashboardSkeleton'
import { MeetingTrendChart } from '@/components/charts/MeetingTrendChart'
import { MeetingCalendar } from '@/components/calendar/MeetingCalendar'

const ATTENDANCE_COLORS = {
  present: '#157f5b',
  late: '#f97316',
  excused: '#2e5fc2',
  sick: '#bdccf0',
  absent: '#b42318',
  not_checked_in: '#dfe5f0',
}

const PRIORITY_TONE = { low: 'neutral', medium: 'info', high: 'warn', urgent: 'danger' }

function greeting(timeZone) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hour12: false }).format(new Date()))
  if (hour < 11) return 'Selamat pagi'
  if (hour < 15) return 'Selamat siang'
  if (hour < 18) return 'Selamat sore'
  return 'Selamat malam'
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const { user, hasPermission } = useAuth()
  const { data, isPending, isError, error, refetch, isFetching, dataUpdatedAt } = useDashboard()
  const { data: refs } = useReferences()
  const tz = data?.timezone ?? 'Asia/Jakarta'
  const firstName = user?.name?.replace(/^(dra?s?\.|dr\.|ir\.)\s*/i, '').split(/[\s,]/)[0]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">
            {greeting(tz)}, {firstName}
          </h1>
          <p className="mt-1 text-sm text-muted">{formatDate(new Date(), { timeZone: tz })}</p>
        </div>
        <div className="flex items-center gap-3">
          {hasPermission('meetings.create') && (
            <Button size="sm" asChild><Link to="/meetings/new">Rapat baru</Link></Button>
          )}
          {dataUpdatedAt > 0 && (
            <span className="tabular text-xs text-subtle">Diperbarui {formatTime(dataUpdatedAt, { timeZone: tz })}</span>
          )}
          <Button variant="outline" size="sm" onClick={() => refetch()} loading={isFetching && !isPending}>
            {!(isFetching && !isPending) && <RefreshCw aria-hidden />}
            Muat ulang
          </Button>
        </div>
      </div>

      {isPending && <DashboardSkeleton />}

      {isError && (
        <Card>
          <ErrorState title="Dashboard gagal dimuat" message={errorMessage(error)} onRetry={refetch} />
        </Card>
      )}

      {data && (
        <>
          <StatGroups stats={data.stats} />

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Tren rapat" description="Jumlah rapat per bulan, enam bulan terakhir" />
              <CardBody>
                {data.meeting_trend.some((m) => m.total > 0) ? (
                  <MeetingTrendChart data={data.meeting_trend} />
                ) : (
                  <EmptyState title="Belum ada data rapat" message="Grafik terisi setelah rapat pertama dijadwalkan." />
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Agenda terdekat" description="Lima rapat berikutnya" />
              <CardBody>
                <UpcomingMeetings meetings={data.upcoming} canCreate={hasPermission('meetings.create')} />
              </CardBody>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Kalender rapat" />
              <CardBody>
                <MeetingCalendar events={data.calendar} timeZone={tz} onEventClick={(e) => navigate(`/meetings/${e.id}`)} />
              </CardBody>
            </Card>

            <div className="space-y-6">
              <Card>
                <CardHeader title="Kehadiran 30 hari" description="Berdasarkan absensi aktual" />
                <CardBody>
                  <StatusBreakdown
                    counts={data.attendance_last_30_days}
                    options={refs?.attendance_statuses}
                    colors={ATTENDANCE_COLORS}
                    emptyTitle="Belum ada data absensi"
                    emptyMessage="Data muncul setelah peserta melakukan check-in."
                  />
                </CardBody>
              </Card>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Notulensi menunggu persetujuan" />
              <CardBody>
                {data.pending_minutes.length ? (
                  <ul className="divide-y divide-line">
                    {data.pending_minutes.map((m) => (
                      <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <Link to={`/meetings/${m.meeting_id}/minutes`} className="block truncate text-sm font-semibold hover:text-cobalt-600 hover:underline">{m.meeting_title}</Link>
                          <p className="text-xs text-muted">{m.meeting_code}</p>
                        </div>
                        <span className="shrink-0 text-xs text-subtle">
                          Diajukan {formatDate(m.submitted_at, { timeZone: tz, weekday: false })}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState compact title="Tidak ada antrean persetujuan" message="Semua notulensi yang diajukan sudah ditinjau." />
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Tindak lanjut terlambat" />
              <CardBody>
                {data.overdue_tasks.length ? (
                  <ul className="divide-y divide-line">
                    {data.overdue_tasks.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <Link to="/follow-ups?overdue=1" className="block truncate text-sm font-semibold hover:text-cobalt-600 hover:underline">{t.title}</Link>
                          <p className="truncate text-xs text-muted" title={t.meeting_title}>
                            Penanggung jawab: {t.assignee}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <Badge tone={PRIORITY_TONE[t.priority]}>
                            {refs?.task_priorities?.find((p) => p.value === t.priority)?.label ?? t.priority}
                          </Badge>
                          <span className="text-xs text-danger-600">
                            Tenggat {formatDate(t.due_date, { timeZone: tz, weekday: false })}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState compact title="Tidak ada tugas terlambat" message="Semua tindak lanjut masih dalam tenggat." />
                )}
              </CardBody>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
