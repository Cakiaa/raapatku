import { DateTime } from 'luxon'
import { MeetingService } from '../src/services/meeting.service'
import { clock, createMeeting, createParticipant, createUser, files, notificationsOf, now, useApp } from './helpers'

const ctx = useApp()
let leader

const localDate = (days) => DateTime.fromJSDate(now()).setZone('Asia/Jakarta').plus({ days }).toFormat('yyyy-MM-dd')

function payload(overrides = {}) {
  return {
    title: 'Rapat Dewan Guru',
    category: 'rapat_guru',
    agenda: '1. Pembukaan\n2. Evaluasi',
    date: localDate(2),
    start_time: '09:00',
    end_time: '11:00',
    timezone: 'Asia/Jakarta',
    type: 'offline',
    location: 'Gedung Utama',
    room: 'Ruang Rapat 1',
    leader_id: leader.id,
    required_participant_ids: [],
    optional_participant_ids: [],
    publish: true,
    ...overrides,
  }
}

beforeEach(async () => {
  leader = await createUser({ roles: ['pimpinan'] }, ctx)
})

describe('API rapat (Feature/Meetings/MeetingApiTest)', () => {
  test('admin creates meeting with participants and attendance rows', async () => {
    await ctx.agent.actingAsRole('admin')
    const a = await createUser({ roles: ['peserta'] }, ctx)
    const b = await createUser({ roles: ['peserta'] }, ctx)
    const opt = await createUser({ roles: ['peserta'] }, ctx)

    const res = await ctx.agent.post('/api/v1/meetings', payload({ required_participant_ids: [a.id, b.id], optional_participant_ids: [opt.id] }))
    expect(res.status).toBe(201)
    expect(res.body.data.status).toBe('scheduled')
    expect(res.body.data.start_time).toBe('09:00')
    expect(res.body.data.summary.participants).toBe(4) // + pimpinan otomatis
    expect(res.body.data.summary.required).toBe(3)
    expect(res.body.data.code).toMatch(/^RPT-\d{6}-0001$/)
    expect(res.body.message).toBe('Rapat dijadwalkan.')

    const meeting = await ctx.db.meeting.findFirst()
    // 09:00 WIB = 02:00 UTC
    expect(meeting.start_at.toISOString().slice(11, 16)).toBe('02:00')
    // Undangan per peserta tidak lagi dibuat: semua peserta memakai satu tautan rapat.
    expect(await ctx.db.meetingInvitation.count({ where: { meeting_id: meeting.id } })).toBe(0)
    expect(await ctx.db.meetingAttendance.count({ where: { meeting_id: meeting.id, status: 'not_checked_in' } })).toBe(4)
    expect(await notificationsOf(a.id, ctx)).toHaveLength(1)
    expect(meeting.attendance_open_at).not.toBeNull()
  })

  test('meeting codes increment per month', async () => {
    await ctx.agent.actingAsRole('admin')
    const first = (await ctx.agent.post('/api/v1/meetings', payload())).body.data.code
    const second = (await ctx.agent.post('/api/v1/meetings', payload({ start_time: '13:00', end_time: '14:00', room: 'Lab' }))).body.data.code
    expect(second).toBe(`${first.slice(0, -4)}0002`)
  })

  test.each(['pimpinan', 'notulis', 'peserta'])('only admin can create meeting (%s → 403)', async (role) => {
    await ctx.agent.actingAsRole(role)
    const res = await ctx.agent.post('/api/v1/meetings', payload())
    expect(res.status).toBe(403)
    expect(res.body.message).toBe('Anda tidak memiliki akses untuk tindakan ini.')
    expect(await ctx.db.meeting.count()).toBe(0)
  })

  test('validation rules', async () => {
    await ctx.agent.actingAsRole('admin')
    const p = await createUser({}, ctx)
    const errorsOf = async (o) => {
      const res = await ctx.agent.post('/api/v1/meetings', payload(o))
      expect(res.status).toBe(422)
      return res.body.errors
    }
    expect((await errorsOf({ end_time: '08:00' })).end_time).toEqual(['Jam selesai harus setelah jam mulai.'])
    expect((await errorsOf({ type: 'online', location: null })).online_link).toEqual(['Link rapat wajib diisi untuk rapat online atau hybrid.'])
    expect((await errorsOf({ type: 'hybrid', online_link: 'https://meet.google.com/x', room: '' })).room).toEqual([
      'Ruangan wajib diisi untuk rapat tatap muka atau hybrid.',
    ])
    // Lokasi tidak lagi wajib (isiannya dihapus dari formulir).
    expect((await ctx.agent.post('/api/v1/meetings', payload({ location: null, room: 'Lab Komputer' }))).status).toBe(201)
    expect((await errorsOf({ date: localDate(-1) })).date).toEqual(['Tanggal dan waktu mulai tidak boleh di masa lalu.'])
    expect((await errorsOf({ required_participant_ids: [p.id, p.id] }))['required_participant_ids.1']).toEqual(['Peserta tidak boleh ditambahkan dua kali.'])
    expect((await errorsOf({ required_participant_ids: [p.id], optional_participant_ids: [p.id] })).optional_participant_ids).toEqual([
      'Peserta tidak boleh sekaligus wajib dan opsional.',
    ])
    expect((await errorsOf({ confirmation_deadline: `${localDate(3)} 08:00` })).confirmation_deadline).toEqual(['Batas konfirmasi harus sebelum rapat dimulai.'])
    expect((await errorsOf({ title: '', category: 'x' })).category).toEqual(['The selected kategori is invalid.'])
    expect((await errorsOf({ date: localDate(400) })).date).toEqual(['Rapat hanya dapat dijadwalkan paling jauh 365 hari ke depan.'])
  })

  test('online meeting drops physical location', async () => {
    await ctx.agent.actingAsRole('admin')
    const res = await ctx.agent.post('/api/v1/meetings', payload({ type: 'online', online_platform: 'Google Meet', online_link: 'https://meet.google.com/abc' }))
    expect(res.status).toBe(201)
    expect(res.body.data.location).toBeNull()
    expect(res.body.data.online_link).toBe('https://meet.google.com/abc')
  })

  test('schedule conflict requires acknowledgement', async () => {
    await ctx.agent.actingAsRole('admin')
    const shared = await createUser({ roles: ['peserta'], name: 'Guru Bersama' }, ctx)
    expect((await ctx.agent.post('/api/v1/meetings', payload({ required_participant_ids: [shared.id] }))).status).toBe(201)

    const clash = payload({ title: 'Rapat Lain', start_time: '10:00', end_time: '12:00', required_participant_ids: [shared.id] })
    const blocked = await ctx.agent.post('/api/v1/meetings', clash)
    expect(blocked.status).toBe(422)
    expect(blocked.body.errors.conflicts[0]).toMatch(/Ruangan Ruang Rapat 1 sudah dipakai; Peserta bentrok: .*Guru Bersama/)

    const qs = new URLSearchParams({ date: clash.date, start_time: '10:00', end_time: '12:00', timezone: 'Asia/Jakarta', room: 'Ruang Rapat 1', location: 'Gedung Utama' })
    qs.append('user_ids[]', shared.id)
    const conflicts = await ctx.agent.get(`/api/v1/meetings/conflicts?${qs}`)
    expect(conflicts.status).toBe(200)
    expect(conflicts.body.data).toHaveLength(1)
    expect(conflicts.body.data[0].reasons).toContain('Peserta bentrok: Guru Bersama')

    expect((await ctx.agent.post('/api/v1/meetings', { ...clash, acknowledge_conflicts: true })).status).toBe(201)
  })

  test('peserta only sees involved meetings with limited detail', async () => {
    const peserta = await createUser({ roles: ['peserta'] }, ctx)
    const mine = await createMeeting({}, ctx)
    await createParticipant(mine, peserta, {}, ctx)
    await createParticipant(mine, await createUser({}, ctx), {}, ctx)
    const other = await createMeeting({}, ctx)
    await ctx.agent.actingAs(peserta)

    const list = await ctx.agent.get('/api/v1/meetings')
    expect(list.body.data).toHaveLength(1)
    expect(list.body.data[0].id).toBe(mine.id)
    expect((await ctx.agent.get(`/api/v1/meetings/${other.id}`)).status).toBe(403)

    const res = await ctx.agent.get(`/api/v1/meetings/${mine.id}`)
    expect(res.status).toBe(200)
    expect(res.body.data.participants[1].confirmation_status).toBeNull()
    expect(res.body.data.can.update).toBe(false)
    expect(res.body.data.summary).toBeUndefined()
    expect(res.body.data.my_participation).not.toBeNull()
  })

  test('admin filters meetings', async () => {
    await ctx.agent.actingAsRole('admin')
    await createMeeting({ title: 'Evaluasi Kurikulum' }, ctx)
    await createMeeting({ title: 'Komite' }, ctx)
    await createMeeting({ title: 'Draft Saja', status: 'draft' }, ctx)

    expect((await ctx.agent.get('/api/v1/meetings?q=Kurikulum')).body.data).toHaveLength(1)
    const drafts = await ctx.agent.get('/api/v1/meetings?status=draft')
    expect(drafts.body.data).toHaveLength(1)
    expect(drafts.body.data[0].title).toBe('Draft Saja')
    expect((await ctx.agent.get('/api/v1/meetings?when=upcoming')).body.data).toHaveLength(3)
    const bad = await ctx.agent.get('/api/v1/meetings?status=bogus')
    expect(bad.status).toBe(422)
    expect(bad.body.errors.status).toEqual(['The selected status is invalid.'])
  })

  test('update reschedules and syncs participants', async () => {
    await ctx.agent.actingAsRole('admin')
    const a = await createUser({ roles: ['peserta'] }, ctx)
    const b = await createUser({ roles: ['peserta'] }, ctx)
    const id = (await ctx.agent.post('/api/v1/meetings', payload({ required_participant_ids: [a.id] }))).body.data.id

    const res = await ctx.agent.put(`/api/v1/meetings/${id}`, payload({ start_time: '13:00', end_time: '15:00', required_participant_ids: [b.id] }))
    expect(res.status).toBe(200)
    expect(res.body.data.start_time).toBe('13:00')

    const ids = (await ctx.db.meetingParticipant.findMany({ where: { meeting_id: id } })).map((p) => p.user_id)
    expect(ids).toContain(b.id)
    expect(ids).not.toContain(a.id)
    expect(await notificationsOf(b.id, ctx)).toHaveLength(1)
    // Peserta lama yang tetap ikut (pimpinan) mendapat pemberitahuan perubahan jadwal.
    expect((await notificationsOf(leader.id, ctx)).map((n) => JSON.parse(n.data).title).sort()).toEqual(['Jadwal rapat berubah', 'Undangan rapat'])
    const audit = await ctx.db.auditLog.findFirst({ where: { action: 'meeting.updated' } })
    expect(audit.new_values.participants).toEqual({ added: 1, removed: 1, updated: 0 })
  })

  test('cancel requires reason and notifies participants', async () => {
    await ctx.agent.actingAsRole('admin')
    const p = await createUser({ roles: ['peserta'] }, ctx)
    const id = (await ctx.agent.post('/api/v1/meetings', payload({ required_participant_ids: [p.id] }))).body.data.id

    const invalid = await ctx.agent.post(`/api/v1/meetings/${id}/cancel`, { reason: '' })
    expect(invalid.status).toBe(422)
    expect(invalid.body.errors.reason).toEqual(['The alasan field is required.'])
    const res = await ctx.agent.post(`/api/v1/meetings/${id}/cancel`, { reason: 'Bentrok kegiatan dinas' })
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('cancelled')

    expect(await notificationsOf(p.id, ctx)).toHaveLength(2) // undangan + pembatalan
    expect((await ctx.agent.post(`/api/v1/meetings/${id}/cancel`, { reason: 'lagi lagi' })).status).toBe(403)
    expect((await ctx.agent.put(`/api/v1/meetings/${id}`, payload())).status).toBe(403)
  })

  test('only draft can be deleted and publish requires participants', async () => {
    await ctx.agent.actingAsRole('admin')
    const draft = (await ctx.agent.post('/api/v1/meetings', payload({ publish: false }))).body.data
    expect(draft.status).toBe('draft')
    expect(await notificationsOf(leader.id, ctx)).toHaveLength(0)

    const bad = await ctx.agent.post(`/api/v1/meetings/${draft.id}/status`, { status: 'completed' })
    expect(bad.status).toBe(409)
    expect(bad.body).toEqual({ message: 'Rapat berstatus "Draft" tidak dapat diubah menjadi "Selesai".', code: 'conflict' })
    const ok = await ctx.agent.post(`/api/v1/meetings/${draft.id}/status`, { status: 'scheduled' })
    expect(ok.status).toBe(200)
    expect(ok.body.data.status).toBe('scheduled')
    expect(await notificationsOf(leader.id, ctx)).toHaveLength(1)

    expect((await ctx.agent.delete(`/api/v1/meetings/${draft.id}`)).status).toBe(403)
    const draft2 = (await ctx.agent.post('/api/v1/meetings', payload({ publish: false, room: 'Lab', start_time: '14:00', end_time: '15:00' }))).body.data.id
    expect((await ctx.agent.delete(`/api/v1/meetings/${draft2}`)).status).toBe(200)
    expect((await ctx.db.meeting.findUnique({ where: { id: draft2 } })).deleted_at).not.toBeNull()
    expect((await ctx.agent.get(`/api/v1/meetings/${draft2}`)).status).toBe(404)
  })

  test('scheduler moves statuses and marks absent', async () => {
    const meeting = await createMeeting({ start_at: new Date(now().getTime() + 3_600_000) }, ctx)
    const p = await createParticipant(meeting, await createUser({}, ctx), {}, ctx)
    await ctx.db.meetingAttendance.create({ data: { meeting_id: meeting.id, meeting_participant_id: p.id, user_id: p.user_id, status: 'not_checked_in' } })
    const service = ctx.app.get(MeetingService)

    clock.travel(90 * 60_000)
    await service.syncStatuses()
    expect((await ctx.db.meeting.findUnique({ where: { id: meeting.id } })).status).toBe('ongoing')

    clock.travel(3 * 3_600_000)
    await service.syncStatuses()
    expect((await ctx.db.meeting.findUnique({ where: { id: meeting.id } })).status).toBe('completed')
    expect((await ctx.db.meetingAttendance.findFirst()).status).toBe('absent')
  })

  test('attachments are private and authorized', async () => {
    await ctx.agent.actingAsRole('admin')
    const id = (await ctx.agent.post('/api/v1/meetings', payload())).body.data.id

    const bad = await ctx.agent.post(`/api/v1/meetings/${id}/attachments`, {}, { files: { file: files.exe() } })
    expect(bad.status).toBe(422)
    expect(bad.body.errors.file).toEqual(['The lampiran field must be a file of type: pdf, doc, docx, xls, xlsx, ppt, pptx, jpg, jpeg, png.'])

    const created = await ctx.agent.post(`/api/v1/meetings/${id}/attachments`, {}, { files: { file: files.pdf() } })
    expect(created.status).toBe(201)
    expect(created.body.data.mime_type).toBe('application/pdf')
    const attId = created.body.data.id

    const dl = await ctx.agent.get(`/api/v1/meetings/${id}/attachments/${attId}`)
    expect(dl.status).toBe(200)
    expect(dl.headers['content-disposition']).toMatch(/attachment; filename="materi\.pdf"/)

    await ctx.agent.actingAsRole('peserta')
    expect((await ctx.agent.get(`/api/v1/meetings/${id}/attachments/${attId}`)).status).toBe(403)
  })

  test('calendar endpoint', async () => {
    await ctx.agent.actingAsRole('admin')
    await createMeeting({ start_at: new Date('2027-01-10T02:00:00Z') }, ctx)
    const res = await ctx.agent.get('/api/v1/meetings/calendar?start=2027-01-01T00:00:00Z&end=2027-02-01T00:00:00Z')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
  })
})
