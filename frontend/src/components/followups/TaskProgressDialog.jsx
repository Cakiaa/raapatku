import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Paperclip, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { followUpsApi } from '@/api/followUpsApi'
import { errorMessage } from '@/api/axios'
import { useDownload } from '@/hooks/useDownload'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'

/** Penanggung jawab memperbarui status, progres, dan bukti penyelesaian. */
export function TaskProgressDialog({ open, onOpenChange, task }) {
  const qc = useQueryClient()
  const fileRef = useRef(null)
  const { busy, download } = useDownload()
  const [form, setForm] = useState({ status: 'open', progress: 0, completion_evidence: '' })
  const [attachments, setAttachments] = useState([])

  useEffect(() => {
    if (open && task) {
      setForm({ status: task.status, progress: task.progress, completion_evidence: task.completion_evidence ?? '' })
      setAttachments(task.attachments ?? [])
    }
  }, [open, task])

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['follow-ups'] })
    qc.invalidateQueries({ queryKey: ['dashboard'] })
  }
  const save = useMutation({
    mutationFn: () => followUpsApi.update(task.id, { ...form, progress: Number(form.progress), completion_evidence: form.completion_evidence || null }),
    onSuccess: (r) => {
      toast.success(r.message)
      refresh()
      onOpenChange(false)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const upload = useMutation({
    mutationFn: (file) => followUpsApi.uploadEvidence(task.id, file),
    onSuccess: (r) => {
      toast.success(r.message)
      setAttachments(r.data.attachments)
      refresh()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Perbarui progres" description={task?.title}>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value, progress: e.target.value === 'done' ? 100 : form.progress })}>
                <option value="open">Belum dikerjakan</option>
                <option value="in_progress">Dalam proses</option>
                <option value="done">Selesai</option>
                {task?.can?.manage && <option value="cancelled">Dibatalkan</option>}
              </Select>
            </Field>
            <Field label={`Progres: ${form.progress}%`}>
              <input type="range" min={0} max={100} step={10} value={form.progress} onChange={(e) => setForm({ ...form, progress: Number(e.target.value) })} className="mt-3 w-full accent-cobalt-600" disabled={form.status === 'done'} />
            </Field>
          </div>
          <Field label="Bukti penyelesaian" hint={form.status === 'done' ? 'Wajib: isi keterangan atau unggah berkas bukti.' : undefined}>
            <Textarea rows={3} value={form.completion_evidence} onChange={(e) => setForm({ ...form, completion_evidence: e.target.value })} placeholder="mis. Jadwal sudah dibagikan di grup guru pada 25 Oktober" />
          </Field>
          <div>
            <input ref={fileRef} type="file" className="sr-only" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) upload.mutate(f)
                e.target.value = ''
              }} />
            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} loading={upload.isPending}>
              {!upload.isPending && <Upload aria-hidden />} Unggah berkas bukti
            </Button>
            {attachments.length > 0 && (
              <ul className="mt-2 space-y-1">
                {attachments.map((a) => (
                  <li key={a.id}>
                    <button type="button" className="inline-flex items-center gap-1.5 text-sm text-cobalt-600 hover:underline disabled:opacity-50" disabled={busy === a.id}
                      onClick={() => download(a.id, `/follow-ups/${task.id}/evidence/${a.id}`, null, a.name)}>
                      <Paperclip className="size-3.5" aria-hidden /> {a.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending}>Simpan progres</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
