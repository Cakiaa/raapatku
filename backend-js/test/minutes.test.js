import { DateTime } from 'luxon'
import { MeetingService } from '../src/services/meeting.service'
import { ScheduledTasks } from '../src/services/scheduled-tasks.service'
import { addHours, addMinutes, dateString } from '../src/core/dates'
import { clock, createMeeting, createUser, files, notificationsOf, now, useApp } from './helpers'

const ctx = useApp()
const localDate = (days) => DateTime.fromJSDate(now()).setZone('Asia/Jakarta').plus({ days }).toFormat('yyyy-MM-dd')

describe('Alur notulensi (Feature/Minutes/MinutesFlowTest)', () => {
  let meeting
  let leader
  let notulis
  let guru
  let admin

  beforeEach(async () => {
    admin = await createUser({ roles: ['admin'] }, ctx)
    leader = await createUser({ roles: ['pimpinan'] }, ctx)
    notulis = await createUser({ roles: ['notulis'] }, ctx)
    guru = await createUser({ roles: ['peserta'] }, ctx)
    meeting = await createMeeting({ leader_id: leader.id, minute_taker_id: notulis.id, created_by: admin.id }, ctx)
    await ctx.prisma.transaction(() => ctx.app.get(MeetingService).syncParticipants(meeting, [guru.id], []))
  })

  const as = (user) => ctx.agent.actingAs(user)

  async function createDraft() {
    await as(notulis)
    const res = await ctx.agent.post(`/api/v1/meetings/${meeting.id}/minutes`, { template: 'rapat_guru' })
    expect(res.status).toBe(201)
    return res.body.data
  }

  async function fill(minute) {
    await as(notulis)
    const res = await ctx.agent.put(`/api/v1/minutes/${minute.id}`, {
      lock: minute.updated_at,
      discussion_summary: 'Pembahasan jadwal PTS.',
      conclusion: 'PTS dilaksanakan minggu depan.',
      decisions: [{ title: 'PTS dimulai 3 November' }, { title: 'Soal dikumpulkan 28 Oktober' }],
      action_items: [{ title: 'Kumpulkan soal', assignee_id: guru.id, due_date: localDate(5), priority: 'high', decision_index: 1 }],
    })
    expect(res.status).toBe(200)
    return res.body.data
  }

  test('only assigned notulis or admin can create', async () => {
    await as(guru)
    expect((await ctx.agent.post(`/api/v1/meetings/${meeting.id}/minutes`)).status).toBe(403)
    await as(await createUser({ roles: ['notulis'] }, ctx))
    expect((await ctx.agent.post(`/api/v1/meetings/${meeting.id}/minutes`)).status).toBe(403)

    const draft = await createDraft()
    expect(draft.status).toBe('draft')
    expect(draft.discussion_summary).toContain('Laporan bidang')
    await as(admin)
    const dup = await ctx.agent.post(`/api/v1/meetings/${meeting.id}/minutes`)
    expect(dup.status).toBe(409)
    expect(dup.body.message).toBe('Notulensi untuk rapat ini sudah ada.')
  })

  test('autosave with decisions, action items and lock', async () => {
    const draft = await createDraft()
    const saved = await fill(draft)
    expect(saved.decisions).toHaveLength(2)
    expect(saved.action_items[0].assignee_name).toBe(guru.name)
    expect(await ctx.db.meetingDecision.count()).toBe(2)

    // Lock lama → 409 (mencegah saling menimpa dari dua perangkat).
    clock.travel(2000)
    expect((await ctx.agent.put(`/api/v1/minutes/${draft.id}`, { lock: saved.updated_at, conclusion: 'v2' })).status).toBe(200)
    const stale = await ctx.agent.put(`/api/v1/minutes/${draft.id}`, { lock: saved.updated_at, conclusion: 'v3' })
    expect(stale.status).toBe(409)

    const invalid = await ctx.agent.put(`/api/v1/minutes/${draft.id}`, { action_items: [{ title: '', assignee_id: 999, due_date: 'besok' }] })
    expect(invalid.status).toBe(422)
    expect(invalid.body.errors).toEqual({
      'action_items.0.title': ['The judul tugas field is required.'],
      'action_items.0.assignee_id': ['The selected penanggung jawab is invalid.'],
      'action_items.0.due_date': ['The tenggat field must match the format Y-m-d.'],
    })
  })

  test('decisions removed from the editor are soft-deleted', async () => {
    const draft = await createDraft()
    const saved = await fill(draft)
    const res = await ctx.agent.put(`/api/v1/minutes/${draft.id}`, { decisions: [{ id: saved.decisions[1].id, title: 'Soal dikumpulkan 29 Oktober' }] })
    expect(res.body.data.decisions).toEqual([{ id: saved.decisions[1].id, title: 'Soal dikumpulkan 29 Oktober', description: null }])
    expect(await ctx.db.meetingDecision.count({ where: { deleted_at: null } })).toBe(1)
    expect(await ctx.db.meetingDecision.count()).toBe(2)
  })

  test('participants cannot see unpublished minutes', async () => {
    await createDraft()
    await as(guru)
    const res = await ctx.agent.get(`/api/v1/meetings/${meeting.id}/minutes`)
    expect(res.status).toBe(200)
    expect(res.body.data).toBeNull()
    expect(res.body.message).toBe('Notulensi belum diterbitkan.')
  })

  test('full approval flow with revision, publish and tasks', async () => {
    const draft = await createDraft()
    await as(notulis)
    const incomplete = await ctx.agent.post(`/api/v1/minutes/${draft.id}/submit`)
    expect(incomplete.status).toBe(422) // template belum berisi kesimpulan
    expect(incomplete.body.message).toBe('Lengkapi ringkasan pembahasan dan kesimpulan sebelum mengajukan.')
    await fill(draft)

    let res = await ctx.agent.post(`/api/v1/minutes/${draft.id}/submit`)
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('pending_approval')
    expect(await notificationsOf(leader.id, ctx)).toHaveLength(1)
    expect((await ctx.agent.put(`/api/v1/minutes/${draft.id}`, { conclusion: 'ubah' })).status).toBe(409)

    // Bukan pimpinan rapat ini → ditolak.
    await as(await createUser({ roles: ['pimpinan'] }, ctx))
    res = await ctx.agent.post(`/api/v1/minutes/${draft.id}/approve`)
    expect(res.status).toBe(403)
    expect(res.body.message).toBe('Hanya pimpinan rapat ini yang dapat menyetujui atau meminta revisi.')
    await as(notulis)
    expect((await ctx.agent.post(`/api/v1/minutes/${draft.id}/approve`)).status).toBe(403)

    await as(leader)
    expect((await ctx.agent.post(`/api/v1/minutes/${draft.id}/request-revision`, { note: '' })).status).toBe(422)
    res = await ctx.agent.post(`/api/v1/minutes/${draft.id}/request-revision`, { note: 'Tambahkan daftar soal per mapel' })
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('revision_required')
    expect(res.body.data.revision_note).toBe('Tambahkan daftar soal per mapel')

    await as(notulis)
    expect((await ctx.agent.put(`/api/v1/minutes/${draft.id}`, { issues: 'Daftar soal per mapel' })).status).toBe(200)
    expect((await ctx.agent.post(`/api/v1/minutes/${draft.id}/submit`)).status).toBe(200)
    await as(leader)
    res = await ctx.agent.post(`/api/v1/minutes/${draft.id}/approve`)
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('approved')
    expect(res.body.data.approved_by).toBe(leader.name)

    await as(notulis)
    expect((await ctx.agent.post(`/api/v1/minutes/${draft.id}/publish`)).status).toBe(403)
    await as(admin)
    res = await ctx.agent.post(`/api/v1/minutes/${draft.id}/publish`)
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('published')

    const task = await ctx.db.followUpTask.findFirst({ include: { decision: true } })
    expect(task.title).toBe('Kumpulkan soal')
    expect(task.assignee_id).toBe(guru.id)
    expect(task.priority).toBe('high')
    expect(task.decision.title).toBe('Soal dikumpulkan 28 Oktober')

    await as(guru)
    res = await ctx.agent.get(`/api/v1/meetings/${meeting.id}/minutes`)
    expect(res.body.data.status).toBe('published')
    expect(res.body.data.can.edit).toBe(false)
    expect((await notificationsOf(guru.id, ctx)).length).toBeGreaterThanOrEqual(2)

    await as(leader)
    const revisions = await ctx.agent.get(`/api/v1/minutes/${draft.id}/revisions`)
    expect(revisions.body.data).toHaveLength(5)
    expect(revisions.body.data[0].snapshot.decisions).toHaveLength(2)
    await as(guru)
    expect((await ctx.agent.get(`/api/v1/minutes/${draft.id}/revisions`)).status).toBe(403)
  })

  test('exports PDF and DOCX', async () => {
    const draft = await createDraft()
    await fill(draft)
    await as(notulis)
    const pdf = await ctx.agent.get(`/api/v1/minutes/${draft.id}/export?format=pdf`, { binary: true })
    expect(pdf.status).toBe(200)
    expect(pdf.headers['content-type']).toBe('application/pdf')
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF')

    const docx = await ctx.agent.get(`/api/v1/minutes/${draft.id}/export?format=docx`, { binary: true })
    expect(docx.status).toBe(200)
    expect(docx.headers['content-disposition']).toContain(`filename="notulensi-${meeting.code.toLowerCase()}.docx"`)
    expect(docx.body.subarray(0, 2).toString()).toBe('PK')

    await as(guru)
    expect((await ctx.agent.get(`/api/v1/minutes/${draft.id}/export?format=pdf`)).status).toBe(403)
  })

  test('minutes index action filter', async () => {
    const draft = await createDraft()
    await fill(draft)
    await ctx.agent.post(`/api/v1/minutes/${draft.id}/submit`)

    await as(leader)
    expect((await ctx.agent.get('/api/v1/minutes?action=1')).body.data).toHaveLength(1)
    await as(notulis)
    expect((await ctx.agent.get('/api/v1/minutes?action=1')).body.data).toHaveLength(0)
    await as(guru)
    expect((await ctx.agent.get('/api/v1/minutes')).body.data).toHaveLength(0)
  })
})

describe('Tindak lanjut (Feature/FollowUps/FollowUpTest)', () => {
  async function task(attrs = {}) {
    return ctx.db.followUpTask.create({
      data: {
        meeting_id: attrs.meeting_id ?? (await createMeeting({}, ctx)).id,
        title: 'Susun jadwal PTS',
        assignee_id: attrs.assignee_id ?? (await createUser({ roles: ['peserta'] }, ctx)).id,
        due_date: new Date(`${localDate(3)}T00:00:00Z`),
        status: 'open',
        ...attrs,
      },
    })
  }

  test('admin creates task and assignee is notified', async () => {
    await ctx.agent.actingAsRole('admin')
    const meeting = await createMeeting({}, ctx)
    const guru = await createUser({ roles: ['peserta'] }, ctx)
    const res = await ctx.agent.post('/api/v1/follow-ups', {
      meeting_id: meeting.id,
      title: 'Perbaiki RPP',
      assignee_id: guru.id,
      due_date: localDate(7),
      priority: 'high',
    })
    expect(res.status).toBe(201)
    expect(res.body.data.priority).toBe('high')
    expect(res.body.data.due_date).toBe(localDate(7))
    const [n] = await notificationsOf(guru.id, ctx)
    expect(JSON.parse(n.data).body).toMatch(/^Perbaiki RPP — tenggat \d{1,2} \S+ \d{4}$/)
  })

  test('assignee updates progress but not other fields', async () => {
    const t = await task()
    await ctx.agent.actingAs({ id: t.assignee_id })
    let res = await ctx.agent.put(`/api/v1/follow-ups/${t.id}`, { progress: 50 })
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('in_progress')
    expect((await ctx.agent.put(`/api/v1/follow-ups/${t.id}`, { title: 'Ubah judul', progress: 60 })).status).toBe(200)
    expect((await ctx.db.followUpTask.findUnique({ where: { id: t.id } })).title).toBe('Susun jadwal PTS')

    res = await ctx.agent.put(`/api/v1/follow-ups/${t.id}`, { status: 'done' })
    expect(res.status).toBe(422)
    expect(res.body).toEqual({ message: 'Isi bukti penyelesaian atau unggah berkas bukti sebelum menandai selesai.', code: 'unprocessable' })
    res = await ctx.agent.put(`/api/v1/follow-ups/${t.id}`, { status: 'done', completion_evidence: 'Jadwal dibagikan di grup guru' })
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('done')
    expect(res.body.data.progress).toBe(100)
    expect((await ctx.db.followUpTask.findUnique({ where: { id: t.id } })).completed_at).not.toBeNull()
  })

  test('other users cannot update or see task', async () => {
    const t = await task()
    await ctx.agent.actingAsRole('peserta')
    expect((await ctx.agent.put(`/api/v1/follow-ups/${t.id}`, { progress: 10 })).status).toBe(403)
    expect((await ctx.agent.get('/api/v1/follow-ups')).body.data).toHaveLength(0)
  })

  test('pimpinan monitors all and overdue filter', async () => {
    await task({ due_date: new Date(`${localDate(-2)}T00:00:00Z`) })
    await task()
    await ctx.agent.actingAsRole('pimpinan')
    const all = await ctx.agent.get('/api/v1/follow-ups')
    expect(all.body.data).toHaveLength(2)
    expect(all.body.meta.summary.overdue).toBe(1)
    const overdue = await ctx.agent.get('/api/v1/follow-ups?overdue=1')
    expect(overdue.body.data).toHaveLength(1)
    expect(overdue.body.data[0].overdue).toBe(true)
    expect((await ctx.agent.post('/api/v1/follow-ups', {})).status).toBe(403)
  })

  test('open tasks are listed before closed ones across pages', async () => {
    const assignee = await createUser({ roles: ['peserta'] }, ctx)
    const meeting = await createMeeting({}, ctx)
    for (let i = 0; i < 4; i++) await task({ meeting_id: meeting.id, assignee_id: assignee.id, status: 'done', title: `Selesai ${i}`, due_date: new Date(`${localDate(-10 + i)}T00:00:00Z`) })
    for (let i = 0; i < 3; i++) await task({ meeting_id: meeting.id, assignee_id: assignee.id, title: `Terbuka ${i}`, due_date: new Date(`${localDate(10 - i)}T00:00:00Z`) })
    await ctx.agent.actingAsRole('admin')
    const p1 = await ctx.agent.get('/api/v1/follow-ups?per_page=5')
    expect(p1.body.data.map((t) => t.title)).toEqual(['Terbuka 2', 'Terbuka 1', 'Terbuka 0', 'Selesai 0', 'Selesai 1'])
    expect(p1.body.meta).toEqual(expect.objectContaining({ current_page: 1, last_page: 2, total: 7, from: 1, to: 5 }))
    const p2 = await ctx.agent.get('/api/v1/follow-ups?per_page=5&page=2')
    expect(p2.body.data.map((t) => t.title)).toEqual(['Selesai 2', 'Selesai 3'])
  })

  test('evidence upload counts as proof', async () => {
    const t = await task()
    await ctx.agent.actingAs({ id: t.assignee_id })
    const up = await ctx.agent.post(`/api/v1/follow-ups/${t.id}/evidence`, {}, { files: { file: files.pdf('bukti.pdf', 50) } })
    expect(up.status).toBe(201)
    expect(up.body.data.attachments).toHaveLength(1)
    expect((await ctx.agent.put(`/api/v1/follow-ups/${t.id}`, { status: 'done' })).status).toBe(200)

    const dl = await ctx.agent.get(`/api/v1/follow-ups/${t.id}/evidence/${up.body.data.attachments[0].id}`)
    expect(dl.status).toBe(200)
    await ctx.agent.actingAsRole('peserta')
    expect((await ctx.agent.get(`/api/v1/follow-ups/${t.id}/evidence/${up.body.data.attachments[0].id}`)).status).toBe(403)
  })

  test('decision must belong to meeting', async () => {
    await ctx.agent.actingAsRole('admin')
    const other = await ctx.db.meetingDecision.create({ data: { meeting_id: (await createMeeting({}, ctx)).id, title: 'Lain' } })
    const res = await ctx.agent.post('/api/v1/follow-ups', {
      meeting_id: (await createMeeting({}, ctx)).id,
      meeting_decision_id: other.id,
      title: 'X',
      assignee_id: (await createUser({}, ctx)).id,
      due_date: localDate(0),
    })
    expect(res.status).toBe(422)
    expect(res.body.message).toBe('Keputusan tidak berasal dari rapat yang dipilih.')
  })

  test('reminders are sent once per type', async () => {
    const meeting = await createMeeting({ start_at: addHours(now(), 20) }, ctx)
    const guru = await createUser({ roles: ['peserta'] }, ctx)
    await ctx.prisma.transaction(() => ctx.app.get(MeetingService).syncParticipants(meeting, [guru.id], []))
    const tasks = ctx.app.get(ScheduledTasks)

    await tasks.sendReminders()
    await tasks.sendReminders()
    expect(await notificationsOf(guru.id, ctx)).toHaveLength(1)

    clock.set(addMinutes(addHours(now(), 19), 30))
    await tasks.sendReminders()
    expect(await notificationsOf(guru.id, ctx)).toHaveLength(2)
    expect((await ctx.db.meetingParticipant.findFirst({ where: { user_id: guru.id } })).reminded_hour_before_at).not.toBeNull()
  })

  test('overdue notification command', async () => {
    const t = await task({ due_date: new Date(`${localDate(-1)}T00:00:00Z`) })
    expect(await ctx.app.get(ScheduledTasks).notifyOverdueTasks()).toBe('Diberi tahu: 1 penanggung jawab.')
    expect(await notificationsOf(t.assignee_id, ctx)).toHaveLength(1)
    expect(dateString(t.due_date)).toBe(localDate(-1))
  })
})
