import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Paperclip, X } from 'lucide-react'
import { toast } from 'sonner'
import { meetingsApi } from '@/api/meetingsApi'
import { applyServerErrors, errorMessage } from '@/api/axios'
import { meetingSchema, toMeetingPayload } from '@/schemas/meetingSchemas'
import { useReferences } from '@/hooks/useReferences'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/states'
import { UserCombobox } from '@/components/forms/UserCombobox'
import { ParticipantPicker } from '@/components/meetings/ParticipantPicker'
import { formatTimeRange } from '@/lib/format'
import { cn } from '@/lib/utils'

function todayPlus(days, tz = 'Asia/Jakarta') {
  const d = new Date(Date.now() + days * 86400000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d)
}

const defaults = {
  title: '', category: '', agenda: '', description: '', date: todayPlus(1), start_time: '09:00', end_time: '11:00',
  timezone: 'Asia/Jakarta', type: 'offline', online_platform: '', online_link: '', room: '',
  leader_id: undefined, moderator_id: null, minute_taker_id: null, required_participant_ids: [], optional_participant_ids: [],
  notes: '', letter_number: '', letter_nature: 'biasa', letter_attachment: '',
}

export default function MeetingFormPage() {
  const { id } = useParams()
  const editing = Boolean(id)
  const meetingQuery = useQuery({ queryKey: ['meeting', id], queryFn: () => meetingsApi.get(id), enabled: editing })

  if (editing && meetingQuery.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    )
  }
  if (editing && meetingQuery.isError) {
    return <ErrorState title="Rapat tidak dapat dimuat" message={errorMessage(meetingQuery.error)} onRetry={meetingQuery.refetch} />
  }
  if (editing && !meetingQuery.data.can.update) {
    return <ErrorState title="Rapat ini tidak dapat diubah" message="Rapat yang sudah selesai atau dibatalkan bersifat final." />
  }
  return <MeetingForm meeting={editing ? meetingQuery.data : null} />
}

function MeetingForm({ meeting }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: refs } = useReferences()
  const [files, setFiles] = useState([])
  const [ackConflicts, setAckConflicts] = useState(false)
  const [serverConflicts, setServerConflicts] = useState(null)
  const [searchParams] = useSearchParams()
  const presetDate = searchParams.get('date')

  const initial = useMemo(() => {
    if (!meeting) return /^\d{4}-\d{2}-\d{2}$/.test(presetDate ?? '') ? { ...defaults, date: presetDate } : defaults
    const ids = (req) =>
      meeting.participants.filter((p) => p.meeting_role === 'peserta' && p.is_required === req).map((p) => p.user.id)
    return {
      ...defaults,
      ...Object.fromEntries(
        ['title', 'category', 'agenda', 'date', 'start_time', 'end_time', 'timezone', 'type'].map((k) => [k, meeting[k]]),
      ),
      description: meeting.description ?? '',
      online_platform: meeting.online_platform ?? '',
      online_link: meeting.online_link ?? '',
      room: meeting.room ?? '',
      notes: meeting.notes ?? '',
      letter_number: meeting.letter_number ?? '',
      letter_nature: meeting.letter_nature ?? 'biasa',
      letter_attachment: meeting.letter_attachment ?? '',
      leader_id: meeting.leader?.id,
      moderator_id: meeting.moderator?.id ?? null,
      minute_taker_id: meeting.minute_taker?.id ?? null,
      required_participant_ids: ids(true),
      optional_participant_ids: ids(false),
    }
  }, [meeting]) // eslint-disable-line react-hooks/exhaustive-deps

  const known = useMemo(
    () => Object.fromEntries((meeting?.participants ?? []).map((p) => [p.user.id, { ...p.user }])),
    [meeting],
  )

  const form = useForm({ resolver: zodResolver(meetingSchema), defaultValues: initial })
  const { register, control, handleSubmit, setValue, setError, formState: { errors, isDirty } } = form
  const v = useWatch({ control })

  // Peringatan bentrok jadwal — dihitung server, diperbarui saat waktu/ruangan/peserta berubah.
  const conflictParams = useMemo(
    () => ({
      date: v.date, start_time: v.start_time, end_time: v.end_time, timezone: v.timezone,
      room: v.type !== 'online' ? v.room || undefined : undefined,
      user_ids: [...(v.required_participant_ids ?? []), ...(v.optional_participant_ids ?? []), v.leader_id, v.moderator_id, v.minute_taker_id].filter(Boolean),
      exclude_id: meeting?.id,
    }),
    [v.date, v.start_time, v.end_time, v.timezone, v.room, v.type, v.required_participant_ids, v.optional_participant_ids, v.leader_id, v.moderator_id, v.minute_taker_id, meeting?.id],
  )
  const [debouncedParams, setDebouncedParams] = useState(conflictParams)
  useEffect(() => {
    const t = setTimeout(() => setDebouncedParams(conflictParams), 500)
    return () => clearTimeout(t)
  }, [conflictParams])
  const validTimes = /^\d{4}-\d{2}-\d{2}$/.test(debouncedParams.date ?? '') && debouncedParams.end_time > debouncedParams.start_time
  const conflictsQuery = useQuery({
    queryKey: ['meeting-conflicts', debouncedParams],
    queryFn: () => meetingsApi.conflicts(debouncedParams),
    enabled: validTimes,
  })
  const conflicts = conflictsQuery.data ?? []
  useEffect(() => setAckConflicts(false), [conflicts.length])

  const mutation = useMutation({
    mutationFn: async ({ values, publish }) => {
      const payload = toMeetingPayload(values, { publish, acknowledge_conflicts: ackConflicts })
      const res = meeting ? await meetingsApi.update(meeting.id, payload) : await meetingsApi.create(payload)
      const saved = res.data
      for (const file of files) {
        try {
          await meetingsApi.uploadAttachment(saved.id, file)
        } catch (e) {
          toast.error(`Lampiran ${file.name} gagal diunggah: ${errorMessage(e)}`)
        }
      }
      return res
    },
    onSuccess: (res) => {
      toast.success(res.message)
      qc.invalidateQueries({ queryKey: ['meetings'] })
      qc.invalidateQueries({ queryKey: ['meeting', String(res.data.id)] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      navigate(`/meetings/${res.data.id}`)
    },
    onError: (error) => {
      const conflictErrors = error?.response?.data?.errors?.conflicts
      if (conflictErrors) {
        setServerConflicts(conflictErrors)
        toast.error('Jadwal bentrok. Periksa peringatan lalu konfirmasi bila tetap ingin menyimpan.')
        return
      }
      if (applyServerErrors(error, setError)) {
        toast.error('Periksa kembali isian yang ditandai.')
        return
      }
      toast.error(errorMessage(error))
    },
  })

  const submit = (publish) =>
    handleSubmit(
      (values) => mutation.mutate({ values, publish }),
      () => toast.error('Periksa kembali isian yang ditandai.'),
    )

  const autoIds = [v.leader_id, v.moderator_id, v.minute_taker_id].filter(Boolean)
  const showLink = v.type !== 'offline'
  const showPlace = v.type !== 'online'
  const hasConflicts = conflicts.length > 0 || (serverConflicts?.length ?? 0) > 0
  const isDraft = !meeting || meeting.status === 'draft'

  return (
    <div className="pb-28">
      <PageHeader
        title={meeting ? `Ubah rapat ${meeting.code}` : 'Rapat baru'}
        description={meeting ? meeting.title : 'Kode rapat dibuat otomatis saat disimpan.'}
        back={{ to: meeting ? `/meetings/${meeting.id}` : '/meetings', label: meeting ? 'Detail rapat' : 'Daftar rapat' }}
      />

      <form noValidate onSubmit={(e) => e.preventDefault()} className="space-y-6">
        <Card>
          <CardHeader title="Informasi rapat" />
          <CardBody className="grid gap-4 md:grid-cols-2">
            <Field label="Judul" required error={errors.title?.message} className="md:col-span-2">
              <Input placeholder="mis. Rapat Evaluasi Tengah Semester" {...register('title')} />
            </Field>
            <Field label="Kategori" required error={errors.category?.message}>
              <Select {...register('category')}>
                <option value="">Pilih kategori</option>
                {refs?.meeting_categories?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </Select>
            </Field>
            <Field label="Jenis rapat" required error={errors.type?.message}>
              <Select {...register('type')}>
                {refs?.meeting_types?.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
            </Field>
            <Field label="Agenda" required error={errors.agenda?.message} hint="Satu butir per baris." className="md:col-span-2">
              <Textarea rows={4} placeholder={'1. Pembukaan\n2. Pembahasan\n3. Penutup'} {...register('agenda')} />
            </Field>
            <Field label="Deskripsi" error={errors.description?.message} className="md:col-span-2">
              <Textarea rows={2} {...register('description')} />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Waktu & tempat" />
          <CardBody className="grid gap-4 md:grid-cols-4">
            <Field label="Tanggal" required error={errors.date?.message} className="md:col-span-2">
              <Input type="date" min={meeting ? undefined : todayPlus(0, v.timezone)} {...register('date')} />
            </Field>
            <Field label="Jam rapat dimulai" required error={errors.start_time?.message}>
              <Input type="time" {...register('start_time')} />
            </Field>
            <Field label="Jam rapat selesai" required error={errors.end_time?.message}>
              <Input type="time" {...register('end_time')} />
            </Field>
            <Field label="Zona waktu" required error={errors.timezone?.message}>
              <Select {...register('timezone')}>
                <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
                <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
                <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
              </Select>
            </Field>

            {showLink && (
              <>
                <Field label="Platform online" error={errors.online_platform?.message}>
                  <Select {...register('online_platform')}>
                    <option value="">Pilih platform</option>
                    {refs?.meeting_platforms?.map((p) => <option key={p} value={p}>{p}</option>)}
                  </Select>
                </Field>
                <Field label="Link rapat" required error={errors.online_link?.message} className="md:col-span-2">
                  <Input type="url" inputMode="url" placeholder="https://meet.google.com/…" {...register('online_link')} />
                </Field>
              </>
            )}
            {showPlace && (
              <Field label="Ruangan" required error={errors.room?.message} className={showLink ? 'md:col-span-4' : 'md:col-span-3'}>
                <Input placeholder="mis. Ruang Rapat 1" {...register('room')} />
              </Field>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Penanggung jawab" description="Ketiganya otomatis menjadi peserta wajib." />
          <CardBody className="grid gap-4 md:grid-cols-3">
            <Field id="f-leader_id" label="Pimpinan rapat" required error={errors.leader_id?.message}>
              <Controller
                control={control}
                name="leader_id"
                render={({ field }) => (
                  <UserCombobox id="f-leader_id" value={field.value} onChange={field.onChange} selectedLabel={meeting?.leader?.name} placeholder="Pilih pimpinan" />
                )}
              />
            </Field>
            <Field id="f-moderator_id" label="Moderator" error={errors.moderator_id?.message}>
              <Controller
                control={control}
                name="moderator_id"
                render={({ field }) => (
                  <UserCombobox id="f-moderator_id" value={field.value} onChange={field.onChange} selectedLabel={meeting?.moderator?.name} placeholder="Opsional" allowClear />
                )}
              />
            </Field>
            <Field id="f-minute_taker_id" label="Notulis" error={errors.minute_taker_id?.message}>
              <Controller
                control={control}
                name="minute_taker_id"
                render={({ field }) => (
                  <UserCombobox id="f-minute_taker_id" value={field.value} onChange={field.onChange} selectedLabel={meeting?.minute_taker?.name} placeholder="Opsional" allowClear />
                )}
              />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Peserta" description="Peserta memilih namanya di tautan undangan rapat untuk absen." />
          <CardBody>
            <ParticipantPicker
              required={v.required_participant_ids ?? []}
              optional={v.optional_participant_ids ?? []}
              known={known}
              autoIds={autoIds}
              error={errors.optional_participant_ids?.message || errors.required_participant_ids?.message}
              onChange={(r, o) => {
                setValue('required_participant_ids', r, { shouldDirty: true, shouldValidate: true })
                setValue('optional_participant_ids', o, { shouldDirty: true, shouldValidate: true })
              }}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Surat undangan" description="Dipakai pada surat undangan dan daftar hadir yang dicetak." />
          <CardBody className="grid gap-4 sm:grid-cols-3">
            <Field label="Nomor surat" hint="Kosongkan agar dibuat otomatis." error={errors.letter_number?.message}>
              <Input placeholder={meeting?.letter_number_display ?? 'Otomatis, mis. 2/UND/X/2026'} {...register('letter_number')} />
            </Field>
            <Field label="Sifat" error={errors.letter_nature?.message}>
              <Select {...register('letter_nature')}>
                <option value="biasa">Biasa</option>
                <option value="penting">Penting</option>
                <option value="segera">Segera</option>
                <option value="rahasia">Rahasia</option>
              </Select>
            </Field>
            <Field label="Lampiran" hint="mis. 1 berkas; kosong = -" error={errors.letter_attachment?.message}>
              <Input placeholder="-" {...register('letter_attachment')} />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Lampiran & catatan" />
          <CardBody className="space-y-4">
            <div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-line-strong px-4 py-2.5 text-sm font-semibold text-muted hover:bg-paper">
                <Paperclip className="size-4" aria-hidden /> Pilih berkas
                <input
                  type="file"
                  multiple
                  className="sr-only"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    setFiles((f) => [...f, ...Array.from(e.target.files ?? [])])
                    e.target.value = ''
                  }}
                />
              </label>
              <p className="mt-1.5 text-xs text-muted">PDF, Office, atau gambar, maksimal 10 MB per berkas. Lampiran lama dikelola di halaman detail.</p>
              {files.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {files.map((f, i) => (
                    <li key={`${f.name}-${i}`} className="flex items-center gap-2 text-sm">
                      <Paperclip className="size-3.5 text-subtle" aria-hidden />
                      <span className="truncate">{f.name}</span>
                      <button type="button" onClick={() => setFiles((all) => all.filter((_, j) => j !== i))} className="rounded p-0.5 text-subtle hover:text-danger-600" aria-label={`Batalkan ${f.name}`}>
                        <X className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Field label="Catatan tambahan" error={errors.notes?.message}>
              <Textarea rows={3} placeholder="mis. Peserta membawa laporan bidang masing-masing." {...register('notes')} />
            </Field>
          </CardBody>
        </Card>
      </form>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur lg:left-[var(--sidebar-w,264px)]">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-3 px-4 py-3 sm:px-6 md:flex-row md:items-center">
          <div className="min-w-0 flex-1 text-sm">
            {hasConflicts ? (
              <div className="flex items-start gap-2 text-warn-600" role="status">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <div className="min-w-0">
                  <p className="font-semibold">Jadwal bentrok dengan {conflicts.length || serverConflicts.length} rapat</p>
                  <ul className="text-xs">
                    {(conflicts.length ? conflicts.map((c) => `${c.title} (${formatTimeRange(c.start_at, c.end_at, v.timezone)}): ${c.reasons.join('; ')}`) : serverConflicts)
                      .slice(0, 3)
                      .map((line) => <li key={line} className="truncate">{line}</li>)}
                  </ul>
                  <Checkbox className="mt-1.5" label="Saya mengerti, tetap simpan" checked={ackConflicts} onChange={(e) => setAckConflicts(e.target.checked)} />
                </div>
              </div>
            ) : (
              <p className={cn('text-muted', !isDirty && 'invisible')}>Ada perubahan yang belum disimpan.</p>
            )}
          </div>
          <div className="flex gap-2">
            {isDraft && (
              <Button variant="outline" onClick={submit(false)} disabled={mutation.isPending || (hasConflicts && !ackConflicts)}>
                Simpan draft
              </Button>
            )}
            <Button onClick={submit(true)} loading={mutation.isPending} disabled={hasConflicts && !ackConflicts}>
              {isDraft ? 'Simpan & jadwalkan' : 'Simpan perubahan'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
