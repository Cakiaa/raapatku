import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { CheckCircle2, Clock, LogIn } from 'lucide-react'
import { toast } from 'sonner'
import { meetingsApi } from '@/api/meetingsApi'
import { errorMessage } from '@/api/axios'
import { useInvalidateMeeting } from '@/hooks/useMeeting'
import { Card, CardBody } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { StatusBadge } from './StatusBadge'
import { formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Konfirmasi & check-in untuk peserta yang sedang login (pimpinan sekolah), tanpa membuka tautan rapat. */
export function MyParticipationCard({ meeting }) {
  const mine = meeting.my_participation
  const invalidate = useInvalidateMeeting()
  const [note, setNote] = useState(mine?.confirmation_note ?? '')
  const tz = meeting.timezone
  const win = meeting.attendance_window

  const confirm = useMutation({
    mutationFn: (status) => meetingsApi.confirm(meeting.id, status, note || null),
    onSuccess: (r) => {
      toast.success(r.message)
      invalidate(meeting.id)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const checkIn = useMutation({
    mutationFn: () => meetingsApi.checkIn(meeting.id),
    onSuccess: (r) => {
      toast.success(r.message)
      invalidate(meeting.id)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  if (!mine) return null
  const checkedIn = ['present', 'late'].includes(mine.attendance_status)
  const final = ['completed', 'cancelled'].includes(meeting.status)
  const deadline = meeting.confirmation_deadline ?? meeting.start_at
  const canConfirm = !final && new Date() <= new Date(deadline)

  return (
    <Card className="border-cobalt-100">
      <CardBody className="grid gap-5 pt-5 md:grid-cols-2">
        <div>
          <p className="text-[13px] font-semibold text-muted">Kehadiran Anda</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <StatusBadge kind="confirmation" value={mine.confirmation_status} />
            <span className="text-xs text-subtle">{mine.is_required ? 'Peserta wajib' : 'Peserta opsional'}</span>
          </div>
          {canConfirm ? (
            <>
              <div className="mt-3 flex flex-wrap gap-2">
                {[
                  ['attending', 'Akan hadir'],
                  ['not_attending', 'Tidak dapat hadir'],
                  ['tentative', 'Belum pasti'],
                ].map(([value, label]) => (
                  <Button
                    key={value}
                    size="sm"
                    variant={mine.confirmation_status === value ? 'ink' : 'outline'}
                    onClick={() => confirm.mutate(value)}
                    disabled={confirm.isPending}
                    aria-pressed={mine.confirmation_status === value}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <Textarea className="mt-2" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Catatan untuk penyelenggara (opsional)" aria-label="Catatan konfirmasi" />
            </>
          ) : (
            <p className="mt-2 text-[13px] text-muted">Batas konfirmasi sudah lewat.</p>
          )}
        </div>

        <div className="md:border-l md:border-line md:pl-5">
          <p className="text-[13px] font-semibold text-muted">Check-in</p>
          {checkedIn ? (
            <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-ok-600">
              <CheckCircle2 className="size-5" aria-hidden />
              Tercatat pukul {formatTime(mine.checked_in_at, { timeZone: tz })}
              {mine.attendance_status === 'late' && <span className="text-seal-700">(terlambat)</span>}
            </p>
          ) : mine.attendance_status !== 'not_checked_in' ? (
            <div className="mt-2"><StatusBadge kind="attendance" value={mine.attendance_status} /></div>
          ) : (
            <>
              <p className={cn('mt-2 flex items-center gap-1.5 text-sm', win.state === 'open' ? 'text-ok-600' : 'text-muted')}>
                <Clock className="size-4" aria-hidden />
                {win.state === 'open' && `Dibuka sampai ${formatTime(win.closes_at, { timeZone: tz })}`}
                {win.state === 'not_open' && `Dibuka pukul ${formatTime(win.opens_at, { timeZone: tz })}`}
                {win.state === 'closed' && 'Absensi sudah ditutup'}
                {win.state === 'cancelled' && 'Rapat dibatalkan'}
              </p>
              <Button className="mt-3" onClick={() => checkIn.mutate()} disabled={win.state !== 'open'} loading={checkIn.isPending}>
                {!checkIn.isPending && <LogIn aria-hidden />} Check-in sekarang
              </Button>
              {meeting.type !== 'offline' && (
                <p className="mt-2 text-xs text-muted">Membuka tautan rapat online tidak dihitung sebagai check-in.</p>
              )}
            </>
          )}
        </div>
      </CardBody>
    </Card>
  )
}
