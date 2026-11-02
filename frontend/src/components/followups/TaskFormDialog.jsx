import { useEffect } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { followUpsApi } from '@/api/followUpsApi'
import { meetingsApi } from '@/api/meetingsApi'
import { applyServerErrors, errorMessage } from '@/api/axios'
import { useReferences } from '@/hooks/useReferences'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { UserCombobox } from '@/components/forms/UserCombobox'

const schema = z.object({
  meeting_id: z.coerce.number({ error: 'Pilih rapat asal.' }).int().positive('Pilih rapat asal.'),
  meeting_decision_id: z.string().optional(),
  title: z.string().trim().min(1, 'Judul tugas wajib diisi.').max(255),
  description: z.string().max(5000).optional(),
  assignee_id: z.coerce.number({ error: 'Pilih penanggung jawab.' }).int().positive('Pilih penanggung jawab.'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pilih tenggat.'),
})

/** Formulir tugas tindak lanjut untuk Admin (buat & ubah). */
export function TaskFormDialog({ open, onOpenChange, task, meetingId }) {
  const qc = useQueryClient()
  const { data: refs } = useReferences()
  const { register, control, handleSubmit, reset, setError, formState: { errors } } = useForm({ resolver: zodResolver(schema) })
  const selectedMeeting = useWatch({ control, name: 'meeting_id' })

  const meetings = useQuery({
    queryKey: ['meetings', { per_page: 50, task_picker: true }],
    queryFn: () => meetingsApi.list({ per_page: 50 }),
    enabled: open && !meetingId,
  })
  const decisions = useQuery({
    queryKey: ['decisions', String(selectedMeeting)],
    queryFn: () => followUpsApi.decisions(selectedMeeting),
    enabled: open && Number(selectedMeeting) > 0,
  })

  useEffect(() => {
    if (!open) return
    reset(task ? {
      meeting_id: task.meeting?.id, meeting_decision_id: task.decision ? String(task.decision.id) : '', title: task.title,
      description: task.description ?? '', assignee_id: task.assignee?.id, priority: task.priority, due_date: task.due_date,
    } : { meeting_id: meetingId, meeting_decision_id: '', title: '', description: '', assignee_id: undefined, priority: 'medium', due_date: '' })
  }, [open, task, meetingId, reset])

  const save = useMutation({
    mutationFn: (v) => {
      const payload = { ...v, meeting_decision_id: v.meeting_decision_id ? Number(v.meeting_decision_id) : null, description: v.description || null }
      return task ? followUpsApi.update(task.id, payload) : followUpsApi.create(payload)
    },
    onSuccess: (r) => {
      toast.success(r.message)
      qc.invalidateQueries({ queryKey: ['follow-ups'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      onOpenChange(false)
    },
    onError: (e) => !applyServerErrors(e, setError) && toast.error(errorMessage(e)),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={task ? 'Ubah tugas tindak lanjut' : 'Tugas tindak lanjut baru'}>
        <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
          {!meetingId && (
            <Field label="Rapat asal" required error={errors.meeting_id?.message}>
              <Select {...register('meeting_id')} disabled={!!task}>
                <option value="">Pilih rapat</option>
                {task?.meeting && <option value={task.meeting.id}>{task.meeting.code} — {task.meeting.title}</option>}
                {meetings.data?.data?.filter((m) => m.id !== task?.meeting?.id).map((m) => (
                  <option key={m.id} value={m.id}>{m.code} — {m.title}</option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Keputusan asal" hint="Opsional. Keputusan dari notulensi rapat terpilih.">
            <Select {...register('meeting_decision_id')} disabled={!decisions.data?.length}>
              <option value="">{decisions.data?.length ? 'Tidak terkait keputusan' : 'Belum ada keputusan tercatat'}</option>
              {decisions.data?.map((d) => <option key={d.id} value={d.id}>{d.sequence}. {d.title}</option>)}
            </Select>
          </Field>
          <Field label="Judul tugas" required error={errors.title?.message}>
            <Input {...register('title')} />
          </Field>
          <Field label="Deskripsi" error={errors.description?.message}>
            <Textarea rows={3} {...register('description')} />
          </Field>
          <Field id="f-assignee_id" label="Penanggung jawab" required error={errors.assignee_id?.message}>
            <Controller control={control} name="assignee_id" render={({ field }) => (
              <UserCombobox id="f-assignee_id" value={field.value} onChange={field.onChange} selectedLabel={task?.assignee?.name} />
            )} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Prioritas" required>
              <Select {...register('priority')}>
                {refs?.task_priorities?.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Select>
            </Field>
            <Field label="Tenggat" required error={errors.due_date?.message}>
              <Input type="date" {...register('due_date')} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
            <Button type="submit" loading={save.isPending}>{task ? 'Simpan perubahan' : 'Buat tugas'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
