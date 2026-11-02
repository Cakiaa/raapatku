import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, ListChecks } from 'lucide-react'
import { meetingsApi } from '@/api/meetingsApi'
import { followUpsApi } from '@/api/followUpsApi'
import { errorMessage } from '@/api/axios'
import { useAuth } from '@/contexts/AuthContext'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { DateTile } from '@/components/meetings/DateTile'
import { StatusBadge } from '@/components/meetings/StatusBadge'
import { formatDate, formatTimeRange } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Beranda untuk Peserta & Notulis: rapat saya yang akan datang dan tugas saya. */
export default function HomePage() {
  const { user, hasPermission } = useAuth()
  const meetings = useQuery({ queryKey: ['meetings', { when: 'upcoming', home: 1 }], queryFn: () => meetingsApi.list({ when: 'upcoming', per_page: 6 }) })
  const tasks = useQuery({
    queryKey: ['follow-ups', { mine: 1, home: 1 }],
    queryFn: () => followUpsApi.list({ mine: 1, per_page: 6 }),
    enabled: hasPermission('followups.view_own'),
  })
  const pendingConfirm = (meetings.data?.data ?? []).filter((m) => m.my_participation?.confirmation_status === 'pending').length

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Halo, {user?.name}</h1>
        <p className="mt-1 text-sm text-muted">
          {pendingConfirm > 0
            ? `${pendingConfirm} undangan rapat menunggu konfirmasi kehadiran Anda.`
            : [user?.position?.name, user?.department?.name].filter(Boolean).join(', ') || 'Selamat datang di RapatKu.'}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Rapat saya berikutnya" action={<Button asChild size="sm" variant="ghost"><Link to="/meetings">Semua rapat</Link></Button>} />
          <CardBody>
            {meetings.isPending ? (
              <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
            ) : meetings.isError ? (
              <ErrorState message={errorMessage(meetings.error)} onRetry={meetings.refetch} />
            ) : meetings.data.data.length === 0 ? (
              <EmptyState icon={CalendarDays} title="Tidak ada rapat terjadwal" message="Undangan rapat baru akan muncul di sini." />
            ) : (
              <ul className="divide-y divide-line">
                {meetings.data.data.map((m) => (
                  <li key={m.id}>
                    <Link to={`/meetings/${m.id}`} className="-mx-2 flex gap-3 rounded-lg px-2 py-3 hover:bg-paper">
                      <DateTile value={m.start_at} timeZone={m.timezone} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{m.title}</p>
                        <p className="tabular text-[13px] text-muted">{formatTimeRange(m.start_at, m.end_at, m.timezone)}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {m.my_participation && <StatusBadge kind="confirmation" value={m.my_participation.confirmation_status} />}
                          {m.status === 'ongoing' && <StatusBadge kind="meeting" value="ongoing" />}
                        </div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        {hasPermission('followups.view_own') && (
          <Card className="lg:col-span-2">
            <CardHeader title="Tugas saya" action={<Button asChild size="sm" variant="ghost"><Link to="/follow-ups?mine=1">Semua tugas</Link></Button>} />
            <CardBody>
              {tasks.isPending ? (
                <Skeleton className="h-32" />
              ) : tasks.isError ? (
                <ErrorState message={errorMessage(tasks.error)} onRetry={tasks.refetch} />
              ) : tasks.data.data.filter((t) => !['done', 'cancelled'].includes(t.status)).length === 0 ? (
                <EmptyState compact icon={ListChecks} title="Tidak ada tugas terbuka" />
              ) : (
                <ul className="space-y-3">
                  {tasks.data.data.filter((t) => !['done', 'cancelled'].includes(t.status)).map((t) => (
                    <li key={t.id} className="text-sm">
                      <p className="font-semibold">{t.title}</p>
                      <p className={cn('text-xs', t.overdue ? 'font-semibold text-danger-600' : 'text-muted')}>
                        Tenggat {formatDate(t.due_date, { weekday: false })}{t.overdue && ' (terlambat)'}, {t.progress}%
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  )
}
