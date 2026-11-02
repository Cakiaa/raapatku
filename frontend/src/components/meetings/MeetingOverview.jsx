import { useRef } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Download, ExternalLink, FileText, MapPin, Paperclip, Trash2, Upload, Users, Video } from 'lucide-react'
import { toast } from 'sonner'
import { meetingsApi } from '@/api/meetingsApi'
import { errorMessage } from '@/api/axios'
import { useDownload } from '@/hooks/useDownload'
import { useInvalidateMeeting } from '@/hooks/useMeeting'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { formatDate, formatTime, formatTimeRange } from '@/lib/format'

function Row({ label, children }) {
  return (
    <div className="grid gap-1 py-2.5 sm:grid-cols-[170px_1fr]">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`)

export function MeetingOverview({ meeting }) {
  const tz = meeting.timezone
  const fileRef = useRef(null)
  const invalidate = useInvalidateMeeting()
  const { busy, download } = useDownload()

  const upload = useMutation({
    mutationFn: (file) => meetingsApi.uploadAttachment(meeting.id, file),
    onSuccess: (r) => {
      toast.success(r.message)
      invalidate(meeting.id)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const remove = useMutation({
    mutationFn: (attId) => meetingsApi.removeAttachment(meeting.id, attId),
    onSuccess: (r) => {
      toast.success(r.message)
      invalidate(meeting.id)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  const place = [meeting.room, meeting.location].filter(Boolean).join(', ')

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title="Detail rapat" />
        <CardBody>
          <dl className="divide-y divide-line">
            <Row label="Tanggal">{formatDate(meeting.start_at, { timeZone: tz })}</Row>
            <Row label="Waktu"><span className="tabular">{formatTimeRange(meeting.start_at, meeting.end_at, tz)}</span></Row>
            <Row label="Kategori">{meeting.category_label}</Row>
            {meeting.type !== 'online' && (
              <Row label="Tempat">
                <span className="inline-flex items-center gap-1.5"><MapPin className="size-4 text-subtle" aria-hidden />{place || '—'}</span>
              </Row>
            )}
            {meeting.type !== 'offline' && (
              <Row label="Rapat online">
                {meeting.online_link ? (
                  <a href={meeting.online_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-cobalt-600 hover:underline">
                    <Video className="size-4" aria-hidden />
                    {meeting.online_platform || 'Buka tautan rapat'}
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                ) : '—'}
              </Row>
            )}
            <Row label="Pimpinan">{meeting.leader?.name ?? '—'}</Row>
            <Row label="Moderator">{meeting.moderator?.name ?? '—'}</Row>
            <Row label="Notulis">{meeting.minute_taker?.name ?? '—'}</Row>
            {meeting.confirmation_deadline && (
              <Row label="Batas konfirmasi">{formatDate(meeting.confirmation_deadline, { timeZone: tz })}, pukul {formatTime(meeting.confirmation_deadline, { timeZone: tz })}</Row>
            )}
            <Row label="Jendela absensi">
              <span className="tabular">{formatTimeRange(meeting.attendance_open_at, meeting.attendance_close_at, tz)}</span>
              <span className="text-muted"> (terlambat setelah {meeting.late_tolerance_minutes} menit)</span>
            </Row>
            {meeting.created_by && <Row label="Dibuat oleh">{meeting.created_by}</Row>}
          </dl>
        </CardBody>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader title="Agenda" />
          <CardBody>
            <p className="text-sm leading-6 whitespace-pre-line">{meeting.agenda}</p>
            {meeting.description && <p className="mt-3 border-t border-line pt-3 text-sm text-muted whitespace-pre-line">{meeting.description}</p>}
            {meeting.notes && (
              <p className="mt-3 rounded-lg bg-seal-50 px-3 py-2 text-[13px] text-seal-700 whitespace-pre-line">{meeting.notes}</p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Lampiran"
            action={meeting.can.update && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  className="sr-only"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) upload.mutate(f)
                    e.target.value = ''
                  }}
                />
                <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} loading={upload.isPending}>
                  {!upload.isPending && <Upload aria-hidden />} Unggah
                </Button>
              </>
            )}
          />
          <CardBody>
            {meeting.attachments?.length ? (
              <ul className="space-y-2">
                {meeting.attachments.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 text-sm">
                    <FileText className="size-4 shrink-0 text-subtle" aria-hidden />
                    <span className="min-w-0 flex-1 truncate" title={a.name}>{a.name}</span>
                    <span className="tabular shrink-0 text-xs text-subtle">{fmtSize(a.size)}</span>
                    <Button variant="ghost" size="icon" aria-label={`Unduh ${a.name}`} loading={busy === a.id}
                      onClick={() => download(a.id, `/meetings/${meeting.id}/attachments/${a.id}`, null, a.name)}>
                      {busy !== a.id && <Download />}
                    </Button>
                    {meeting.can.update && (
                      <Button variant="ghost" size="icon" aria-label={`Hapus ${a.name}`} onClick={() => remove.mutate(a.id)}>
                        <Trash2 />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted"><Paperclip className="size-4" aria-hidden /> Tidak ada lampiran.</p>
            )}
          </CardBody>
        </Card>

        {!meeting.summary && (
          <Card>
            <CardHeader title="Peserta" />
            <CardBody>
              <p className="mb-2 flex items-center gap-1.5 text-[13px] text-muted"><Users className="size-4" aria-hidden />{meeting.participants?.length} orang diundang</p>
              <ul className="space-y-1 text-sm">
                {meeting.participants?.map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <span className="truncate">{p.user.name}</span>
                    <span className="shrink-0 text-xs text-subtle">{p.is_required ? 'Wajib' : 'Opsional'}</span>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  )
}
