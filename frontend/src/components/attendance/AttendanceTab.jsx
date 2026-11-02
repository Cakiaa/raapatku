import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ClipboardList, FileSpreadsheet, FileText, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { attendanceApi } from '@/api/attendanceApi'
import { errorMessage } from '@/api/axios'
import { useInvalidateMeeting } from '@/hooks/useMeeting'
import { useReferences } from '@/hooks/useReferences'
import { useDownload } from '@/hooks/useDownload'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Table, TD, TH, THead, TR } from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/states'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { StatusBadge } from '@/components/meetings/StatusBadge'
import { CategoryAttendanceTable } from './CategoryAttendanceTable'
import { formatDate, formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const METHOD = { invitation_link: 'Tautan undangan (lama)', account: 'Akun', qr: 'Tautan/QR rapat', admin: 'Dicatat Admin' }

export function AttendanceTab({ meeting }) {
  const invalidate = useInvalidateMeeting()
  const { data: refs } = useReferences()
  const { busy, download } = useDownload()
  const [correcting, setCorrecting] = useState(null)
  const [form, setForm] = useState({ status: 'present', reason: '', note: '' })
  const [formError, setFormError] = useState(null)
  const tz = meeting.timezone

  const query = useQuery({
    queryKey: ['meeting-attendance', String(meeting.id)],
    queryFn: () => attendanceApi.forMeeting(meeting.id),
    refetchInterval: (q) => (q.state.data?.window?.state === 'open' ? 15000 : false),
  })

  const correct = useMutation({
    mutationFn: () => attendanceApi.correct(meeting.id, correcting.participant_id, form),
    onSuccess: (r) => {
      toast.success(r.message)
      setCorrecting(null)
      invalidate(meeting.id)
    },
    onError: (e) => setFormError(e?.response?.data?.errors?.reason?.[0] ?? errorMessage(e)),
  })

  if (query.isPending) return <Skeleton className="h-80 rounded-xl" />
  if (query.isError) return <Card><ErrorState message={errorMessage(query.error)} onRetry={query.refetch} /></Card>

  const { recap, window: win, participants } = query.data
  const stat = [
    ['Hadir', recap.by_status.present, 'text-ok-600'],
    ['Terlambat', recap.by_status.late, 'text-seal-700'],
    ['Izin / sakit', recap.by_status.excused + recap.by_status.sick, ''],
    ['Tidak hadir', recap.by_status.absent, 'text-danger-600'],
    ['Belum check-in', recap.by_status.not_checked_in, 'text-muted'],
  ]

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="grid gap-5 pt-5 lg:grid-cols-[220px_1fr_auto] lg:items-center">
          <div>
            <p className="text-xs text-muted">Kehadiran peserta wajib</p>
            <p className="tabular text-4xl font-bold tracking-tight">
              {recap.required_attendance_rate ?? 0}<span className="text-xl text-muted">%</span>
            </p>
            <p className="tabular text-xs text-muted">{recap.required_attended} dari {recap.required} peserta wajib</p>
          </div>
          <dl className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {stat.map(([label, v, color]) => (
              <div key={label}>
                <dt className="text-xs text-muted">{label}</dt>
                <dd className={cn('tabular text-xl font-bold', color)}>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" loading={busy === 'pdf'} onClick={() => download('pdf', `/meetings/${meeting.id}/attendance/export`, { format: 'pdf' }, `absensi-${meeting.code}.pdf`)}>
              {busy !== 'pdf' && <FileText aria-hidden />} PDF
            </Button>
            <Button variant="outline" size="sm" loading={busy === 'xlsx'} onClick={() => download('xlsx', `/meetings/${meeting.id}/attendance/export`, { format: 'xlsx' }, `absensi-${meeting.code}.xlsx`)}>
              {busy !== 'xlsx' && <FileSpreadsheet aria-hidden />} Excel
            </Button>
          </div>
        </CardBody>
        <div className={cn('flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm', win.state === 'open' && 'bg-ok-50')}>
          <span className={win.state === 'open' ? 'font-semibold text-ok-600' : 'text-muted'}>
            {win.state === 'open' && `Absensi dibuka sampai ${formatTime(win.closes_at, { timeZone: tz })}. Daftar diperbarui otomatis.`}
            {win.state === 'not_open' && `Absensi dibuka ${formatDate(win.opens_at, { timeZone: tz, weekday: false })} pukul ${formatTime(win.opens_at, { timeZone: tz })}.`}
            {win.state === 'closed' && 'Absensi sudah ditutup. Koreksi tetap dapat dilakukan Admin dengan alasan.'}
            {win.state === 'cancelled' && 'Rapat dibatalkan.'}
          </span>
          <Button size="sm" variant="ink" asChild>
            <Link to={`/meetings/${meeting.id}/daftar-hadir`}><ClipboardList aria-hidden /> Cetak daftar hadir</Link>
          </Button>
        </div>
      </Card>

      {recap.by_position?.length > 0 && (
        <Card>
          <CardHeader title="Kehadiran per kategori" description="Wakil kepala sekolah, guru, staf, dan karyawan." />
          <CategoryAttendanceTable rows={recap.by_position} />
        </Card>
      )}

      <Card>
        <CardHeader title="Daftar hadir" description="Waktu check-in menurut jam server." />
        <Table>
          <THead>
            <tr>
              <TH>Peserta</TH>
              <TH>Konfirmasi</TH>
              <TH>Status</TH>
              <TH className="hidden md:table-cell">Check-in</TH>
              {meeting.can.correct_attendance && <TH className="w-12"><span className="sr-only">Koreksi</span></TH>}
            </tr>
          </THead>
          <tbody>
            {participants.map((p) => (
              <TR key={p.participant_id}>
                <TD>
                  <p className="font-semibold">{p.user.name}</p>
                  <p className="text-xs text-muted">{[p.is_required ? 'Wajib' : 'Opsional', p.user.position].filter(Boolean).join(', ')}</p>
                </TD>
                <TD><StatusBadge kind="confirmation" value={p.confirmation_status} /></TD>
                <TD>
                  <StatusBadge kind="attendance" value={p.status} />
                  {p.correction_reason && (
                    <p className="mt-1 max-w-56 text-xs text-muted" title={p.correction_reason}>
                      Dikoreksi {p.corrected_by}: {p.correction_reason}
                    </p>
                  )}
                </TD>
                <TD className="tabular hidden text-muted md:table-cell">
                  {p.checked_in_at ? `${formatTime(p.checked_in_at, { timeZone: tz })}, ${METHOD[p.method] ?? ''}` : '—'}
                </TD>
                {meeting.can.correct_attendance && (
                  <TD>
                    <Button variant="ghost" size="icon" aria-label={`Koreksi absensi ${p.user.name}`} onClick={() => {
                      setCorrecting(p)
                      setForm({ status: p.status === 'not_checked_in' ? 'present' : p.status, reason: '', note: p.note ?? '' })
                      setFormError(null)
                    }}>
                      <Pencil />
                    </Button>
                  </TD>
                )}
              </TR>
            ))}
          </tbody>
        </Table>
      </Card>

      <Dialog open={!!correcting} onOpenChange={(v) => !v && setCorrecting(null)}>
        <DialogContent size="sm" title={`Koreksi absensi ${correcting?.user.name ?? ''}`} description="Setiap koreksi tercatat di audit log beserta alasannya.">
          <div className="space-y-4">
            <Field label="Status kehadiran" required>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {refs?.attendance_statuses?.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
            </Field>
            <Field label="Alasan koreksi" required error={formError}>
              <Textarea rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="mis. Surat izin diserahkan ke TU" />
            </Field>
            <Field label="Catatan">
              <Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCorrecting(null)}>Batal</Button>
            <Button onClick={() => correct.mutate()} loading={correct.isPending}>Simpan koreksi</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
