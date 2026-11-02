import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, MoreHorizontal, Pencil, Trash2, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import { followUpsApi } from '@/api/followUpsApi'
import { errorMessage } from '@/api/axios'
import { Table, TD, TH, THead, TR } from '@/components/ui/table'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { StatusBadge } from '@/components/meetings/StatusBadge'
import { TaskFormDialog } from './TaskFormDialog'
import { TaskProgressDialog } from './TaskProgressDialog'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'

export function TaskTable({ tasks, showMeeting = true }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(null)
  const [progressing, setProgressing] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const remove = useMutation({
    mutationFn: (id) => followUpsApi.remove(id),
    onSuccess: (r) => {
      toast.success(r.message)
      qc.invalidateQueries({ queryKey: ['follow-ups'] })
      setDeleting(null)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <>
      <Table>
        <THead>
          <tr>
            <TH>Tugas</TH>
            <TH className="hidden md:table-cell">Penanggung jawab</TH>
            <TH>Tenggat</TH>
            <TH>Status</TH>
            <TH className="hidden lg:table-cell">Progres</TH>
            <TH className="w-12"><span className="sr-only">Aksi</span></TH>
          </tr>
        </THead>
        <tbody>
          {tasks.map((t) => (
            <TR key={t.id}>
              <TD>
                <p className="font-semibold">{t.title}</p>
                {showMeeting && t.meeting && (
                  <Link to={`/meetings/${t.meeting.id}`} className="text-xs text-muted hover:text-cobalt-600 hover:underline">{t.meeting.title}</Link>
                )}
                {t.decision && <p className="text-xs text-subtle">Keputusan: {t.decision.title}</p>}
                <p className="mt-0.5 text-xs text-muted md:hidden">{t.assignee?.name}</p>
              </TD>
              <TD className="hidden md:table-cell">{t.assignee?.name}</TD>
              <TD>
                <span className={cn('tabular inline-flex items-center gap-1 text-sm whitespace-nowrap', t.overdue && 'font-semibold text-danger-600')}>
                  {t.overdue && <AlertCircle className="size-3.5" aria-label="Terlambat" />}
                  {formatDate(t.due_date, { weekday: false })}
                </span>
                <div className="mt-1"><StatusBadge kind="priority" value={t.priority} /></div>
              </TD>
              <TD><StatusBadge kind="task" value={t.status} /></TD>
              <TD className="hidden lg:table-cell">
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-24 overflow-hidden rounded-full bg-paper" role="progressbar" aria-valuenow={t.progress} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-cobalt-600" style={{ width: `${t.progress}%` }} />
                  </div>
                  <span className="tabular text-xs text-muted">{t.progress}%</span>
                </div>
              </TD>
              <TD>
                {(t.can.update_progress || t.can.manage) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger className="grid size-8 place-items-center rounded-md text-muted hover:bg-paper" aria-label={`Aksi untuk ${t.title}`}>
                      <MoreHorizontal className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      {t.can.update_progress && <DropdownMenuItem onSelect={() => setProgressing(t)}><TrendingUp aria-hidden /> Perbarui progres</DropdownMenuItem>}
                      {t.can.manage && <DropdownMenuItem onSelect={() => setEditing(t)}><Pencil aria-hidden /> Ubah tugas</DropdownMenuItem>}
                      {t.can.manage && (
                        <DropdownMenuItem onSelect={() => setDeleting(t)} className="text-danger-600 [&_svg]:text-danger-600">
                          <Trash2 aria-hidden /> Hapus
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </TD>
            </TR>
          ))}
        </tbody>
      </Table>

      <TaskFormDialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)} task={editing} />
      <TaskProgressDialog open={!!progressing} onOpenChange={(v) => !v && setProgressing(null)} task={progressing} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={`Hapus tugas "${deleting?.title}"?`}
        confirmLabel="Hapus"
        tone="danger"
        loading={remove.isPending}
        onConfirm={() => remove.mutate(deleting.id)}
      />
    </>
  )
}
