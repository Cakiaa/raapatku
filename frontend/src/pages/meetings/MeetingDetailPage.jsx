import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { CalendarCheck2, CheckCheck, FileText, MoreHorizontal, Pencil, Trash2, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { meetingsApi } from '@/api/meetingsApi'
import { errorMessage } from '@/api/axios'
import { useMeeting, useInvalidateMeeting } from '@/hooks/useMeeting'
import { useQueryParams } from '@/hooks/useQueryParams'
import { useAuth } from '@/contexts/AuthContext'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardBody } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/states'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { StatusBadge } from '@/components/meetings/StatusBadge'
import { MeetingOverview } from '@/components/meetings/MeetingOverview'
import { MyParticipationCard } from '@/components/meetings/MyParticipationCard'
import { ShareLinkCard } from '@/components/meetings/ShareLinkCard'
import { ParticipantsTab } from '@/components/meetings/ParticipantsTab'
import { MeetingTasksTab } from '@/components/meetings/MeetingTasksTab'
import { AttendanceTab } from '@/components/attendance/AttendanceTab'
import ForbiddenPage from '@/pages/errors/ForbiddenPage'
import NotFoundPage from '@/pages/errors/NotFoundPage'

export default function MeetingDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const query = useMeeting(id)
  const invalidate = useInvalidateMeeting()
  const [params, setParams] = useQueryParams({ tab: 'overview' })
  const [dialog, setDialog] = useState(null)

  const status = useMutation({
    mutationFn: (s) => meetingsApi.setStatus(id, s),
    onSuccess: (r) => {
      toast.success(r.message)
      invalidate(id)
      setDialog(null)
    },
    onError: (e) => {
      toast.error(errorMessage(e))
      setDialog(null)
    },
  })
  const cancel = useMutation({
    mutationFn: (reason) => meetingsApi.cancel(id, reason),
    onSuccess: (r) => {
      toast.success(r.message)
      invalidate(id)
      setDialog(null)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const remove = useMutation({
    mutationFn: () => meetingsApi.remove(id),
    onSuccess: (r) => {
      toast.success(r.message)
      invalidate(id)
      navigate('/meetings', { replace: true })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  if (query.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-80" />
        <Skeleton className="h-10 w-full max-w-lg" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    )
  }
  if (query.isError) {
    const code = query.error?.response?.status
    if (code === 403) return <ForbiddenPage />
    if (code === 404) return <NotFoundPage />
    return <ErrorState title="Rapat tidak dapat dimuat" message={errorMessage(query.error)} onRetry={query.refetch} />
  }

  const m = query.data
  const can = m.can
  const isStaffView = Boolean(m.summary)
  const tab = params.tab

  return (
    <div>
      <PageHeader
        back={{ to: '/meetings', label: 'Rapat' }}
        title={m.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge kind="meeting" value={m.status} />
            <span>{m.code}</span>
          </span>
        }
        actions={
          <>
            {can.update && m.status === 'draft' && (
              <Button onClick={() => setDialog('publish')}><CalendarCheck2 aria-hidden /> Jadwalkan</Button>
            )}
            {can.update && (
              <Button variant="outline" asChild><Link to={`/meetings/${m.id}/edit`}><Pencil aria-hidden /> Ubah</Link></Button>
            )}
            {can.view_minutes && (
              <Button variant="outline" asChild><Link to={`/meetings/${m.id}/minutes`}><FileText aria-hidden /> Notulensi</Link></Button>
            )}
            {(can.cancel || can.delete || (can.update && ['scheduled', 'ongoing'].includes(m.status))) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="Aksi lain"><MoreHorizontal /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {can.update && ['scheduled', 'ongoing'].includes(m.status) && (
                    <DropdownMenuItem onSelect={() => setDialog('complete')}><CheckCheck aria-hidden /> Tandai selesai</DropdownMenuItem>
                  )}
                  {can.cancel && (
                    <DropdownMenuItem onSelect={() => setDialog('cancel')} className="text-danger-600 [&_svg]:text-danger-600">
                      <XCircle aria-hidden /> Batalkan rapat
                    </DropdownMenuItem>
                  )}
                  {can.delete && (
                    <DropdownMenuItem onSelect={() => setDialog('delete')} className="text-danger-600 [&_svg]:text-danger-600">
                      <Trash2 aria-hidden /> Hapus draft
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        }
      />

      {m.status === 'cancelled' && (
        <Card className="mb-6 border-danger-600/30 bg-danger-50">
          <CardBody className="pt-4 text-sm text-danger-600">
            <p className="font-semibold">Rapat dibatalkan</p>
            {m.cancel_reason && <p className="mt-0.5">Alasan: {m.cancel_reason}</p>}
          </CardBody>
        </Card>
      )}

      <ShareLinkCard meeting={m} />

      {m.my_participation && m.status !== 'cancelled' && (
        <div className="mb-6">
          <MyParticipationCard meeting={m} />
        </div>
      )}

      <Tabs value={tab} onValueChange={(t) => setParams({ tab: t })}>
        <TabsList className="mb-5">
          <TabsTrigger value="overview">Ringkasan</TabsTrigger>
          {isStaffView && <TabsTrigger value="participants">Peserta</TabsTrigger>}
          {can.view_attendance && <TabsTrigger value="attendance">Absensi</TabsTrigger>}
          {(hasPermission('followups.view_all') || hasPermission('followups.manage')) && <TabsTrigger value="tasks">Tindak lanjut</TabsTrigger>}
        </TabsList>
        <TabsContent value="overview"><MeetingOverview meeting={m} /></TabsContent>
        {isStaffView && <TabsContent value="participants"><ParticipantsTab meeting={m} /></TabsContent>}
        {can.view_attendance && <TabsContent value="attendance"><AttendanceTab meeting={m} /></TabsContent>}
        <TabsContent value="tasks"><MeetingTasksTab meeting={m} /></TabsContent>
      </Tabs>

      <ConfirmDialog
        open={dialog === 'publish'}
        onOpenChange={(v) => !v && setDialog(null)}
        title="Jadwalkan rapat ini?"
        description="Setelah dijadwalkan, tautan undangan rapat muncul di halaman ini untuk dibagikan ke peserta."
        confirmLabel="Jadwalkan"
        loading={status.isPending}
        onConfirm={() => status.mutate('scheduled')}
      />
      <ConfirmDialog
        open={dialog === 'complete'}
        onOpenChange={(v) => !v && setDialog(null)}
        title="Tandai rapat selesai?"
        description="Status menjadi final. Peserta yang belum check-in dicatat tidak hadir setelah jendela absensi berakhir."
        confirmLabel="Tandai selesai"
        loading={status.isPending}
        onConfirm={() => status.mutate('completed')}
      />
      <ConfirmDialog
        open={dialog === 'cancel'}
        onOpenChange={(v) => !v && setDialog(null)}
        title="Batalkan rapat?"
        description="Tautan undangan dicabut dan peserta diberi tahu. Tindakan ini tidak dapat dibatalkan."
        confirmLabel="Batalkan rapat"
        tone="danger"
        reasonLabel="Alasan pembatalan"
        reasonPlaceholder="mis. Bentrok dengan kegiatan dinas"
        loading={cancel.isPending}
        onConfirm={(reason) => cancel.mutate(reason)}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={(v) => !v && setDialog(null)}
        title="Hapus draft rapat?"
        description="Draft dan daftar pesertanya dihapus."
        confirmLabel="Hapus"
        tone="danger"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  )
}
