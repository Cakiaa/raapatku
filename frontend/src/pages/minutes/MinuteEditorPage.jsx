import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, FileDown, FileText, History, Plus, Send, Trash2, Undo2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { minutesApi } from '@/api/minutesApi'
import { errorMessage } from '@/api/axios'
import { useDownload } from '@/hooks/useDownload'
import { useReferences } from '@/hooks/useReferences'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { StatusBadge } from '@/components/meetings/StatusBadge'
import { UserCombobox } from '@/components/forms/UserCombobox'
import { AutoGrowTextarea } from '@/components/minutes/AutoGrowTextarea'
import { RevisionHistoryDialog } from '@/components/minutes/RevisionHistoryDialog'
import { formatDate, formatRelative, formatTimeRange } from '@/lib/format'
import ForbiddenPage from '@/pages/errors/ForbiddenPage'

const SECTIONS = [
  ['discussion_summary', 'Ringkasan pembahasan', 'Jalannya rapat dan poin pembahasan per agenda.'],
  ['issues', 'Masalah', 'Kendala atau persoalan yang muncul.'],
  ['proposals', 'Usulan', 'Usulan dari peserta.'],
  ['conclusion', 'Kesimpulan', 'Rangkuman hasil rapat. Wajib sebelum diajukan.'],
]

export default function MinuteEditorPage() {
  const { id } = useParams()
  const query = useQuery({ queryKey: ['minute', id], queryFn: () => minutesApi.forMeeting(id) })

  if (query.isPending) return <div className="space-y-4"><Skeleton className="h-8 w-72" /><Skeleton className="h-[480px] rounded-xl" /></div>
  if (query.isError) {
    if (query.error?.response?.status === 403) return <ForbiddenPage />
    return <ErrorState title="Notulensi tidak dapat dimuat" message={errorMessage(query.error)} onRetry={query.refetch} />
  }
  if (!query.data.data) return <CreateMinute meetingId={id} info={query.data} />
  return <MinuteEditor key={query.data.data.id} initial={query.data.data} meetingId={id} />
}

function CreateMinute({ meetingId, info }) {
  const qc = useQueryClient()
  const [template, setTemplate] = useState('umum')
  const create = useMutation({
    mutationFn: () => minutesApi.create(meetingId, template),
    onSuccess: (r) => {
      toast.success(r.message)
      qc.invalidateQueries({ queryKey: ['minute', meetingId] })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <div>
      <PageHeader title="Notulensi" back={{ to: `/meetings/${meetingId}`, label: 'Detail rapat' }} />
      <Card>
        <EmptyState
          icon={FileText}
          title={info.message}
          message={info.can_create ? 'Pilih template sebagai kerangka awal. Isinya dapat diubah sepenuhnya.' : 'Notulensi akan tampil di sini setelah diterbitkan.'}
          action={info.can_create && (
            <div className="flex flex-col items-center gap-2 sm:flex-row">
              <Select value={template} onChange={(e) => setTemplate(e.target.value)} aria-label="Template notulensi" className="w-56">
                {info.templates.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
              <Button onClick={() => create.mutate()} loading={create.isPending}>Mulai menulis notulensi</Button>
            </div>
          )}
        />
      </Card>
    </div>
  )
}

function MinuteEditor({ initial, meetingId }) {
  const qc = useQueryClient()
  const { data: refs } = useReferences()
  const { busy, download } = useDownload()
  const [minute, setMinute] = useState(initial)
  const [draft, setDraft] = useState(() => toDraft(initial))
  const [saveState, setSaveState] = useState({ status: 'saved', at: initial.updated_at })
  const [dialog, setDialog] = useState(null)
  const lockRef = useRef(initial.updated_at)
  const dirtyRef = useRef(false)
  const editable = minute.can.edit
  const tz = minute.meeting.timezone

  const applyServer = useCallback((data) => {
    setMinute(data)
    lockRef.current = data.updated_at
    qc.setQueryData(['minute', meetingId], (old) => (old ? { ...old, data } : old))
  }, [qc, meetingId])

  const save = useMutation({
    mutationFn: (payload) => minutesApi.update(minute.id, { ...payload, lock: lockRef.current }),
    onMutate: () => setSaveState((s) => ({ ...s, status: 'saving' })),
    onSuccess: (r) => {
      applyServer(r.data)
      dirtyRef.current = false
      setSaveState({ status: 'saved', at: r.data.updated_at })
    },
    onError: (e) => {
      const status = e?.response?.status
      setSaveState((s) => ({ ...s, status: status === 409 ? 'conflict' : 'error', message: errorMessage(e) }))
      if (status === 422) toast.error(Object.values(e.response.data.errors ?? {})[0]?.[0] ?? errorMessage(e))
    },
  })

  // Autosave 1,5 detik setelah berhenti mengetik.
  const update = (patch) => {
    setDraft((d) => ({ ...d, ...patch }))
    dirtyRef.current = true
    setSaveState((s) => (s.status === 'conflict' ? s : { ...s, status: 'pending' }))
  }
  useEffect(() => {
    if (!editable || !dirtyRef.current || saveState.status === 'conflict') return
    const t = setTimeout(() => save.mutate(toPayload(draft)), 1500)
    return () => clearTimeout(t)
  }, [draft]) // eslint-disable-line react-hooks/exhaustive-deps

  // Peringatan bila menutup tab dengan perubahan belum tersimpan.
  useEffect(() => {
    const handler = (e) => {
      if (dirtyRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])

  const reloadFromServer = async () => {
    const res = await minutesApi.forMeeting(meetingId)
    applyServer(res.data)
    setDraft(toDraft(res.data))
    dirtyRef.current = false
    setSaveState({ status: 'saved', at: res.data.updated_at })
  }

  const flow = useMutation({
    mutationFn: async ({ action, note }) => {
      if (dirtyRef.current && editable) {
        const r = await minutesApi.update(minute.id, { ...toPayload(draft), lock: lockRef.current })
        applyServer(r.data)
        dirtyRef.current = false
      }
      const fn = { submit: minutesApi.submit, approve: minutesApi.approve, publish: minutesApi.publish }[action]
      return action === 'revision' ? minutesApi.requestRevision(minute.id, note) : fn(minute.id)
    },
    onSuccess: (r) => {
      toast.success(r.message)
      applyServer(r.data)
      setDraft(toDraft(r.data))
      setDialog(null)
      qc.invalidateQueries({ queryKey: ['minutes'] })
      qc.invalidateQueries({ queryKey: ['meeting', String(meetingId)] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      qc.invalidateQueries({ queryKey: ['follow-ups'] })
    },
    onError: (e) => {
      toast.error(errorMessage(e))
      setDialog(null)
    },
  })

  const decisions = draft.decisions
  const items = draft.action_items

  return (
    <div className="pb-24">
      <PageHeader
        back={{ to: `/meetings/${meetingId}`, label: 'Detail rapat' }}
        title={`Notulensi: ${minute.meeting.title}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge kind="minute" value={minute.status} />
            <span>{minute.meeting.code}</span>
            <span className="tabular">{formatDate(minute.meeting.start_at, { timeZone: tz, weekday: false })}, {formatTimeRange(minute.meeting.start_at, minute.meeting.end_at, tz)}</span>
          </span>
        }
        actions={
          <>
            {minute.can.view_revisions && (
              <Button variant="outline" size="sm" onClick={() => setDialog('history')}><History aria-hidden /> Riwayat</Button>
            )}
            <Button variant="outline" size="sm" loading={busy === 'pdf'} onClick={() => download('pdf', `/minutes/${minute.id}/export`, { format: 'pdf' }, `notulensi-${minute.meeting.code}.pdf`)}>
              {busy !== 'pdf' && <FileDown aria-hidden />} PDF
            </Button>
            <Button variant="outline" size="sm" loading={busy === 'docx'} onClick={() => download('docx', `/minutes/${minute.id}/export`, { format: 'docx' }, `notulensi-${minute.meeting.code}.docx`)}>
              {busy !== 'docx' && <FileDown aria-hidden />} DOCX
            </Button>
          </>
        }
      />

      {minute.status === 'revision_required' && minute.revision_note && (
        <Card className="mb-6 border-warn-600/30 bg-warn-50">
          <CardBody className="pt-4 text-sm text-warn-600">
            <p className="font-semibold">Pimpinan meminta revisi</p>
            <p className="mt-0.5 whitespace-pre-line">{minute.revision_note}</p>
          </CardBody>
        </Card>
      )}
      {minute.status === 'approved' && (
        <Card className="mb-6 border-cobalt-100 bg-cobalt-50">
          <CardBody className="pt-4 text-sm text-cobalt-700">
            Disetujui {minute.approved_by} {formatRelative(minute.approved_at)}. {minute.can.publish ? 'Terbitkan agar peserta dapat membaca dan tugas tindak lanjut dibuat.' : 'Menunggu diterbitkan Admin.'}
          </CardBody>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Isi notulensi" />
            <CardBody className="space-y-5">
              {SECTIONS.map(([key, label, hint]) => (
                <div key={key}>
                  <label htmlFor={`m-${key}`} className="text-[13px] font-semibold">{label}</label>
                  <p className="mb-1.5 text-xs text-muted">{hint}</p>
                  {editable ? (
                    <AutoGrowTextarea id={`m-${key}`} value={draft[key]} onChange={(v) => update({ [key]: v })} minRows={key === 'discussion_summary' ? 6 : 3} />
                  ) : (
                    <p className="rounded-lg bg-paper px-3 py-2 text-sm leading-6 whitespace-pre-line">{minute[key] || '—'}</p>
                  )}
                </div>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Keputusan rapat"
              action={editable && (
                <Button size="sm" variant="outline" onClick={() => update({ decisions: [...decisions, { title: '', description: '' }] })}><Plus aria-hidden /> Keputusan</Button>
              )}
            />
            <CardBody>
              {decisions.length === 0 ? (
                <p className="text-sm text-muted">Belum ada keputusan.</p>
              ) : (
                <ol className="space-y-3">
                  {decisions.map((d, i) => (
                    <li key={d.id ?? `new-${i}`} className="flex gap-3">
                      <span className="tabular mt-2 w-5 shrink-0 text-sm font-bold text-muted">{i + 1}.</span>
                      <div className="flex-1 space-y-1.5">
                        {editable ? (
                          <>
                            <Input value={d.title} placeholder="Isi keputusan" aria-label={`Keputusan ${i + 1}`}
                              onChange={(e) => update({ decisions: decisions.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                            <AutoGrowTextarea value={d.description} minRows={1} placeholder="Keterangan (opsional)" aria-label={`Keterangan keputusan ${i + 1}`}
                              onChange={(v) => update({ decisions: decisions.map((x, j) => (j === i ? { ...x, description: v } : x)) })} />
                          </>
                        ) : (
                          <>
                            <p className="text-sm font-semibold">{d.title}</p>
                            {d.description && <p className="text-sm text-muted whitespace-pre-line">{d.description}</p>}
                          </>
                        )}
                      </div>
                      {editable && (
                        <Button variant="ghost" size="icon" aria-label={`Hapus keputusan ${i + 1}`}
                          onClick={() => update({
                            decisions: decisions.filter((_, j) => j !== i),
                            action_items: items.map((a) => ({ ...a, decision_index: a.decision_index === i ? null : a.decision_index > i ? a.decision_index - 1 : a.decision_index })),
                          })}>
                          <Trash2 />
                        </Button>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Rencana tindak lanjut"
              description="Menjadi tugas dengan penanggung jawab dan tenggat saat notulensi diterbitkan."
              action={editable && (
                <Button size="sm" variant="outline" onClick={() => update({ action_items: [...items, { title: '', assignee_id: null, due_date: '', priority: 'medium', decision_index: null }] })}>
                  <Plus aria-hidden /> Tugas
                </Button>
              )}
            />
            <CardBody>
              {items.length === 0 ? (
                <p className="text-sm text-muted">Belum ada rencana tindak lanjut.</p>
              ) : (
                <ul className="space-y-4">
                  {items.map((a, i) => (
                    <li key={i} className="rounded-lg border border-line p-3">
                      {editable ? (
                        <div className="grid gap-2 md:grid-cols-2">
                          <Input className="md:col-span-2" value={a.title} placeholder="Judul tugas" aria-label={`Judul tugas ${i + 1}`}
                            onChange={(e) => update({ action_items: items.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                          <UserCombobox value={a.assignee_id} selectedLabel={a.assignee_name} placeholder="Penanggung jawab" aria-label={`Penanggung jawab tugas ${i + 1}`}
                            onChange={(v) => update({ action_items: items.map((x, j) => (j === i ? { ...x, assignee_id: v } : x)) })} />
                          <Input type="date" value={a.due_date} aria-label={`Tenggat tugas ${i + 1}`}
                            onChange={(e) => update({ action_items: items.map((x, j) => (j === i ? { ...x, due_date: e.target.value } : x)) })} />
                          <Select value={a.priority ?? 'medium'} aria-label={`Prioritas tugas ${i + 1}`}
                            onChange={(e) => update({ action_items: items.map((x, j) => (j === i ? { ...x, priority: e.target.value } : x)) })}>
                            {refs?.task_priorities?.map((p) => <option key={p.value} value={p.value}>Prioritas {p.label.toLowerCase()}</option>)}
                          </Select>
                          <div className="flex gap-2">
                            <Select className="flex-1" value={a.decision_index ?? ''} aria-label={`Keputusan asal tugas ${i + 1}`}
                              onChange={(e) => update({ action_items: items.map((x, j) => (j === i ? { ...x, decision_index: e.target.value === '' ? null : Number(e.target.value) } : x)) })}>
                              <option value="">Tanpa keputusan asal</option>
                              {decisions.map((d, k) => <option key={k} value={k}>Keputusan {k + 1}{d.title ? `: ${d.title.slice(0, 40)}` : ''}</option>)}
                            </Select>
                            <Button variant="ghost" size="icon" aria-label={`Hapus tugas ${i + 1}`} onClick={() => update({ action_items: items.filter((_, j) => j !== i) })}><Trash2 /></Button>
                          </div>
                        </div>
                      ) : (
                        <div className="text-sm">
                          <p className="font-semibold">{a.title}</p>
                          <p className="text-muted">{a.assignee_name}, tenggat {formatDate(a.due_date, { weekday: false })}</p>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader title="Daftar hadir" description="Ditarik dari absensi aktual." />
            <CardBody>
              <p className="text-xs font-semibold text-ok-600">Hadir ({minute.attendance.present.length})</p>
              <ul className="mt-1 mb-3 space-y-0.5 text-sm">
                {minute.attendance.present.map((p) => <li key={p.name}>{p.name}{p.status === 'late' && <span className="text-xs text-seal-700"> (terlambat)</span>}</li>)}
              </ul>
              <p className="text-xs font-semibold text-danger-600">Tidak hadir ({minute.attendance.absent.length})</p>
              <ul className="mt-1 space-y-0.5 text-sm">
                {minute.attendance.absent.map((p) => <li key={p.name}>{p.name} <span className="text-xs text-muted">({p.status_label.toLowerCase()})</span></li>)}
              </ul>
              <div className="mt-4">
                <label htmlFor="m-attendance_notes" className="text-[13px] font-semibold">Catatan kehadiran</label>
                {editable ? (
                  <AutoGrowTextarea id="m-attendance_notes" minRows={2} value={draft.attendance_notes} onChange={(v) => update({ attendance_notes: v })} placeholder="mis. Bu Dewi izin tugas dinas" />
                ) : (
                  <p className="text-sm text-muted">{minute.attendance_notes || '—'}</p>
                )}
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Agenda rapat" />
            <CardBody><p className="text-sm whitespace-pre-line">{minute.meeting.agenda}</p></CardBody>
          </Card>
        </aside>
      </div>

      {/* Bilah aksi bawah */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur lg:left-[var(--sidebar-w,264px)]">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <SaveIndicator state={saveState} editable={editable} onReload={reloadFromServer} onRetry={() => save.mutate(toPayload(draft))} />
          <div className="ml-auto flex flex-wrap gap-2">
            {minute.can.request_revision && (
              <Button variant="outline" onClick={() => setDialog('revision')}><Undo2 aria-hidden /> Minta revisi</Button>
            )}
            {minute.can.approve && (
              <Button onClick={() => setDialog('approve')}><CheckCircle2 aria-hidden /> Setujui</Button>
            )}
            {minute.can.submit && (
              <Button onClick={() => setDialog('submit')} disabled={saveState.status === 'conflict'}><Send aria-hidden /> Ajukan ke pimpinan</Button>
            )}
            {minute.can.publish && (
              <Button variant="ink" onClick={() => setDialog('publish')}><Upload aria-hidden /> Terbitkan</Button>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog open={dialog === 'submit'} onOpenChange={(v) => !v && setDialog(null)} title="Ajukan notulensi?"
        description={`Notulensi dikunci dan dikirim ke ${minute.meeting.leader} untuk diperiksa.`} confirmLabel="Ajukan"
        loading={flow.isPending} onConfirm={() => flow.mutate({ action: 'submit' })} />
      <ConfirmDialog open={dialog === 'approve'} onOpenChange={(v) => !v && setDialog(null)} title="Setujui notulensi?"
        description="Setelah disetujui, Admin dapat menerbitkannya kepada peserta." confirmLabel="Setujui"
        loading={flow.isPending} onConfirm={() => flow.mutate({ action: 'approve' })} />
      <ConfirmDialog open={dialog === 'revision'} onOpenChange={(v) => !v && setDialog(null)} title="Minta revisi"
        description="Notulis menerima catatan ini dan dapat mengubah notulensi kembali." confirmLabel="Kirim permintaan revisi" tone="primary"
        reasonLabel="Catatan revisi" reasonPlaceholder="Bagian yang perlu diperbaiki"
        loading={flow.isPending} onConfirm={(note) => flow.mutate({ action: 'revision', note })} />
      <ConfirmDialog open={dialog === 'publish'} onOpenChange={(v) => !v && setDialog(null)} title="Terbitkan notulensi?"
        description={`Semua peserta dapat membaca notulensi${items.length ? ` dan ${items.length} tugas tindak lanjut dibuat untuk penanggung jawabnya` : ''}. Notulensi terbit tidak dapat diubah.`}
        confirmLabel="Terbitkan" loading={flow.isPending} onConfirm={() => flow.mutate({ action: 'publish' })} />
      {minute.can.view_revisions && <RevisionHistoryDialog open={dialog === 'history'} onOpenChange={(v) => !v && setDialog(null)} minuteId={minute.id} />}
    </div>
  )
}

function SaveIndicator({ state, editable, onReload, onRetry }) {
  if (!editable) return <p className="text-sm text-muted">Notulensi hanya dapat dibaca pada status ini.</p>
  const map = {
    saved: <span className="text-muted">Tersimpan {state.at ? formatRelative(state.at) : ''}</span>,
    pending: <span className="text-muted">Perubahan belum disimpan…</span>,
    saving: <span className="text-muted">Menyimpan…</span>,
    error: (
      <span className="text-danger-600">
        Gagal menyimpan: {state.message}{' '}
        <button type="button" className="font-semibold underline" onClick={onRetry}>Coba lagi</button>
      </span>
    ),
    conflict: (
      <span className="text-warn-600">
        {state.message}{' '}
        <button type="button" className="font-semibold underline" onClick={onReload}>Muat versi terbaru</button>
      </span>
    ),
  }
  return <p className="text-sm" role="status" aria-live="polite">{map[state.status]}</p>
}

function toDraft(m) {
  return {
    discussion_summary: m.discussion_summary ?? '',
    issues: m.issues ?? '',
    proposals: m.proposals ?? '',
    conclusion: m.conclusion ?? '',
    attendance_notes: m.attendance_notes ?? '',
    decisions: m.decisions.map((d) => ({ id: d.id, title: d.title, description: d.description ?? '' })),
    action_items: m.action_items.map((a) => ({ ...a, priority: a.priority ?? 'medium', decision_index: a.decision_index ?? null })),
  }
}

/** Butir kosong tidak dikirim agar autosave tidak gagal saat baris baru belum diisi. */
function toPayload(d) {
  // Indeks keputusan disesuaikan karena keputusan kosong tidak ikut dikirim.
  const indexMap = new Map()
  const decisions = []
  d.decisions.forEach((x, i) => {
    if (x.title.trim()) {
      indexMap.set(i, decisions.length)
      decisions.push(x)
    }
  })
  return {
    ...d,
    decisions,
    action_items: d.action_items
      .filter((a) => a.title.trim() && a.assignee_id && /^\d{4}-\d{2}-\d{2}$/.test(a.due_date ?? ''))
      .map(({ title, description, assignee_id, due_date, priority, decision_index }) => ({
        title, description, assignee_id, due_date, priority,
        decision_index: decision_index === null || decision_index === undefined ? null : indexMap.get(decision_index) ?? null,
      })),
  }
}
