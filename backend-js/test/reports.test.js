import { MeetingService } from '../src/services/meeting.service'
import { NotificationService } from '../src/core/notification.service'
import { Gate } from '../src/core/gate'
import { loadUser } from '../src/core/guards'
import { AttendanceStatus, MeetingStatus, MinuteStatus } from '../src/enums'
import { isUniqueViolation } from '../src/core/prisma.service'
import { clock, createMeeting, createParticipant, createUser, now, useApp } from './helpers'

const ctx = useApp()
const d = (s) => new Date(`${s}T00:00:00Z`)

describe('Laporan (Feature/Reports/ReportTest)', () => {
  let meeting
  beforeEach(async () => {
    meeting = await createMeeting({ status: 'completed', start_at: new Date('2026-10-05T02:00:00Z'), category: 'rapat_guru' }, ctx)
    await createMeeting({ status: 'cancelled', start_at: new Date('2026-10-08T02:00:00Z'), category: 'koordinasi' }, ctx)
    await createMeeting({ start_at: new Date('2026-12-01T02:00:00Z') }, ctx) // di luar periode

    const [a, b, c] = [await createUser({ roles: ['peserta'] }, ctx), await createUser({ roles: ['peserta'] }, ctx), await createUser({ roles: ['peserta'] }, ctx)]
    await ctx.prisma.transaction(() => ctx.app.get(MeetingService).syncParticipants(meeting, [a.id, b.id], [c.id]))
    const set = (u, status) => ctx.db.meetingAttendance.updateMany({ where: { meeting_id: meeting.id, user_id: u }, data: { status } })
    await set(a.id, 'present')
    await set(b.id, 'absent')
    await set(c.id, 'late')
    await set(meeting.leader_id, 'present') // pimpinan otomatis: hadir

    await ctx.db.followUpTask.create({ data: { meeting_id: meeting.id, title: 'Tugas terlambat', assignee_id: a.id, due_date: d('2026-10-10'), status: 'open' } })
    await ctx.db.followUpTask.create({ data: { meeting_id: meeting.id, title: 'Tugas beres', assignee_id: a.id, due_date: d('2026-10-10'), status: 'done' } })
    clock.set(new Date('2026-10-23T03:00:00Z'))
  })

  test('meetings report matches database', async () => {
    await ctx.agent.actingAsRole('admin')
    const res = await ctx.agent.get('/api/v1/reports/meetings?from=2026-10-01&to=2026-10-31')
    expect(res.status).toBe(200)
    expect(res.body.data.total).toBe(2)
    expect(res.body.data.by_status.completed).toBe(1)
    expect(res.body.data.by_status.cancelled).toBe(1)
    expect(res.body.data.rows[0].required_rate).toBe(66.7) // 2 dari 3 wajib (pimpinan + a hadir, b tidak)
    expect(res.body.data.rows[0].minute_status_label).toBe('Belum dibuat')
    expect(res.body.data.period).toEqual({ from: '2026-10-01', to: '2026-10-31', label: '1 Oktober 2026 – 31 Oktober 2026' })
    expect((await ctx.agent.get('/api/v1/reports/meetings?from=2026-10-01&to=2026-10-31&category=koordinasi')).body.data.total).toBe(1)
  })

  test('attendance report', async () => {
    await ctx.agent.actingAsRole('pimpinan')
    const { data } = (await ctx.agent.get('/api/v1/reports/attendance?from=2026-10-01&to=2026-10-31')).body
    expect(data.meetings).toBe(1)
    expect(data.required_total).toBe(3)
    expect(data.required_attended).toBe(2)
    expect(data.required_rate).toBe(66.7)
    expect(data.absent).toHaveLength(1)
    expect(data.late).toHaveLength(1)
  })

  test('follow-ups report', async () => {
    await ctx.agent.actingAsRole('admin')
    const { data } = (await ctx.agent.get('/api/v1/reports/follow-ups?from=2026-10-01&to=2026-10-31')).body
    expect(data.total).toBe(2)
    expect(data.by_status.done).toBe(1)
    expect(data.overdue).toBe(1)
    expect(data.unapproved_minutes).toHaveLength(1)
  })

  test('exports PDF and XLSX', async () => {
    await ctx.agent.actingAsRole('admin')
    for (const type of ['meetings', 'attendance', 'follow-ups']) {
      const pdf = await ctx.agent.get(`/api/v1/reports/${type}/export?format=pdf&from=2026-10-01&to=2026-10-31`, { binary: true })
      expect(pdf.status).toBe(200)
      expect(pdf.headers['content-type']).toBe('application/pdf')
      expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF')
      const xlsx = await ctx.agent.get(`/api/v1/reports/${type}/export?format=xlsx&from=2026-10-01&to=2026-10-31`, { binary: true })
      expect(xlsx.status).toBe(200)
      expect(xlsx.body.subarray(0, 2).toString()).toBe('PK')
      expect(xlsx.headers['content-disposition']).toContain('-2026-10-01-sd-2026-10-31.xlsx')
    }
    expect((await ctx.agent.get(`/api/v1/meetings/${meeting.id}/attendance/export?format=pdf`, { binary: true })).status).toBe(200)
    const xlsx = await ctx.agent.get(`/api/v1/meetings/${meeting.id}/attendance/export?format=xlsx`, { binary: true })
    expect(xlsx.body.subarray(0, 2).toString()).toBe('PK')
  })

  test('access control', async () => {
    await ctx.agent.actingAsRole('peserta')
    expect((await ctx.agent.get('/api/v1/reports/meetings')).status).toBe(403)
    await ctx.agent.actingAsRole('pimpinan')
    expect((await ctx.agent.get('/api/v1/reports/meetings/export?format=pdf')).status).toBe(403) // ekspor khusus Admin
    const res = await ctx.agent.get('/api/v1/reports/meetings?from=2026-10-31&to=2026-10-01')
    expect(res.status).toBe(422)
    expect(res.body.errors.to).toEqual(['The tanggal akhir field must be a date after or equal to tanggal awal.'])
  })
})

describe('Dashboard (Feature/Dashboard/DashboardStatsTest)', () => {
  test('dashboard numbers match database', async () => {
    // 10:00 WIB = 03:00 UTC
    clock.set(new Date('2026-10-22T03:00:00Z'))
    const admin = await ctx.agent.actingAsRole('admin')

    const today = await createMeeting({ start_at: new Date('2026-10-22T06:00:00Z') }, ctx)
    await createMeeting({ start_at: new Date('2026-10-30T02:00:00Z') }, ctx) // mendatang
    await createMeeting({ status: 'completed', start_at: new Date('2026-10-01T02:00:00Z') }, ctx)
    await createMeeting({ status: 'cancelled', start_at: new Date('2026-10-22T07:00:00Z') }, ctx)

    const p1 = await createParticipant(today, await createUser({}, ctx), {}, ctx)
    const p2 = await createParticipant(today, await createUser({}, ctx), {}, ctx)
    await createParticipant(today, await createUser({}, ctx), { is_required: false }, ctx)
    await ctx.db.meetingAttendance.create({ data: { meeting_id: today.id, meeting_participant_id: p1.id, user_id: p1.user_id, status: 'present', checked_in_at: now() } })
    await ctx.db.meetingAttendance.create({ data: { meeting_id: today.id, meeting_participant_id: p2.id, user_id: p2.user_id, status: 'not_checked_in' } })
    await ctx.db.meetingMinute.create({ data: { meeting_id: today.id, status: 'pending_approval', submitted_at: now() } })
    await ctx.db.followUpTask.create({ data: { meeting_id: today.id, title: 'Susun jadwal', assignee_id: admin.id, due_date: d('2026-10-20'), status: 'open' } })
    await ctx.db.followUpTask.create({ data: { meeting_id: today.id, title: 'Sudah beres', assignee_id: admin.id, due_date: d('2026-10-20'), status: 'done' } })

    const { data } = (await ctx.agent.get('/api/v1/dashboard')).body
    expect(data.stats).toEqual({
      total_meetings: 4,
      today_meetings: 1,
      upcoming_meetings: 1,
      completed_meetings: 1,
      required_participants_today: 2,
      attended_today: 1,
      not_checked_in_today: 1, // peserta opsional tidak dihitung
      minutes_pending_approval: 1,
      overdue_follow_ups: 1,
    })
    expect(data.meeting_trend).toHaveLength(6)
    expect(data.meeting_trend[5]).toEqual({ month: '2026-10', total: 4, completed: 1, cancelled: 1 })
    expect(data.pending_minutes).toHaveLength(1)
    expect(data.overdue_tasks[0].title).toBe('Susun jadwal')
  })

  test('pimpinan dashboard is scoped to their meetings', async () => {
    const pimpinan = await ctx.agent.actingAsRole('pimpinan')
    await createMeeting({ leader_id: pimpinan.id }, ctx)
    for (let i = 0; i < 3; i++) await createMeeting({}, ctx)
    expect((await ctx.agent.get('/api/v1/dashboard')).body.data.stats.total_meetings).toBe(1)
  })

  test('today uses institution timezone', async () => {
    // 23:30 WIB 22 Okt = 16:30 UTC; rapat 01:00 WIB 23 Okt (18:00 UTC 22 Okt) BUKAN hari ini.
    clock.set(new Date('2026-10-22T16:30:00Z'))
    await ctx.agent.actingAsRole('admin')
    await createMeeting({ start_at: new Date('2026-10-22T18:00:00Z') }, ctx)
    const { stats } = (await ctx.agent.get('/api/v1/dashboard')).body.data
    expect(stats.today_meetings).toBe(0)
    expect(stats.upcoming_meetings).toBe(1)
  })

  test('empty dashboard returns zeroes', async () => {
    await ctx.agent.actingAsRole('admin')
    const { data } = (await ctx.agent.get('/api/v1/dashboard')).body
    expect(data.stats.total_meetings).toBe(0)
    expect(data.upcoming).toEqual([])
  })
})

describe('Notifikasi (Feature/Notifications/NotificationTest)', () => {
  const notify = (userId, title, body = null, url = null) => ctx.app.get(NotificationService).send([userId], title, body, url)

  test('user sees only own notifications with unread count', async () => {
    const user = await ctx.agent.actingAsRole('peserta')
    await notify(user.id, 'Undangan rapat baru', 'Rapat Dewan Guru', '/beranda')
    await notify((await createUser({}, ctx)).id, 'Milik orang lain')
    const res = await ctx.agent.get('/api/v1/notifications')
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0]).toEqual(expect.objectContaining({ type: 'SystemMessage', data: { title: 'Undangan rapat baru', body: 'Rapat Dewan Guru', url: '/beranda' } }))
    expect(res.body.meta.unread_count).toBe(1)
  })

  test('user can mark notification as read', async () => {
    const user = await ctx.agent.actingAsRole('peserta')
    await notify(user.id, 'Halo')
    const { id } = await ctx.db.notification.findFirst()
    expect((await ctx.agent.post(`/api/v1/notifications/${id}/read`)).status).toBe(200)
    expect((await ctx.agent.get('/api/v1/notifications')).body.meta.unread_count).toBe(0)
  })

  test("user cannot mark someone else's notification", async () => {
    const other = await createUser({}, ctx)
    await notify(other.id, 'Rahasia')
    const { id } = await ctx.db.notification.findFirst()
    await ctx.agent.actingAsRole('peserta')
    const res = await ctx.agent.post(`/api/v1/notifications/${id}/read`)
    expect(res.status).toBe(404)
    expect(res.body.code).toBe('not_found')
    expect((await ctx.db.notification.findFirst()).read_at).toBeNull()
  })

  test('mark all read', async () => {
    const user = await ctx.agent.actingAsRole('admin')
    await notify(user.id, 'A')
    await notify(user.id, 'B')
    expect((await ctx.agent.post('/api/v1/notifications/read-all')).status).toBe(200)
    expect(await ctx.db.notification.count({ where: { read_at: null } })).toBe(0)
  })

  test('app-info is public and minimal', async () => {
    const res = await ctx.agent.get('/api/v1/app-info')
    expect(res.status).toBe(200)
    expect(Object.keys(res.body.data).sort()).toEqual(['app_name', 'institution_name'])
  })
})

describe('Constraint database (Feature/Database/SchemaConstraintTest)', () => {
  const expectUnique = async (fn) => {
    const error = await fn().then(() => null, (e) => e)
    expect(isUniqueViolation(error)).toBe(true)
  }

  test('meeting code is unique', async () => {
    await createMeeting({ code: 'RPT-202610-0001' }, ctx)
    await expectUnique(() => createMeeting({ code: 'RPT-202610-0001' }, ctx))
  })

  test('participant cannot be added twice to same meeting', async () => {
    const meeting = await createMeeting({}, ctx)
    const user = await createUser({}, ctx)
    await createParticipant(meeting, user, {}, ctx)
    await expectUnique(() => createParticipant(meeting, user, {}, ctx))
  })

  test('participant has only one attendance row per meeting', async () => {
    const meeting = await createMeeting({}, ctx)
    const p = await createParticipant(meeting, await createUser({}, ctx), {}, ctx)
    const row = { meeting_id: meeting.id, meeting_participant_id: p.id, user_id: p.user_id, status: 'present', checked_in_at: now() }
    await ctx.db.meetingAttendance.create({ data: row })
    await expectUnique(() => ctx.db.meetingAttendance.create({ data: row }))
  })

  test('meeting has only one main minute', async () => {
    const meeting = await createMeeting({}, ctx)
    await ctx.db.meetingMinute.create({ data: { meeting_id: meeting.id } })
    await expectUnique(() => ctx.db.meetingMinute.create({ data: { meeting_id: meeting.id } }))
  })
})

describe('State machine (Unit/Enums/StateMachineTest)', () => {
  test('meeting transitions', () => {
    const t = MeetingStatus.canTransitionTo
    expect(t('draft', 'scheduled')).toBe(true)
    expect(t('scheduled', 'ongoing')).toBe(true)
    expect(t('ongoing', 'completed')).toBe(true)
    expect(t('scheduled', 'cancelled')).toBe(true)
    expect(t('completed', 'ongoing')).toBe(false)
    expect(t('cancelled', 'scheduled')).toBe(false)
    expect(t('draft', 'completed')).toBe(false)
  })

  test('minute approval flow', () => {
    const t = MinuteStatus.canTransitionTo
    expect(t('draft', 'pending_approval')).toBe(true)
    expect(t('pending_approval', 'approved')).toBe(true)
    expect(t('pending_approval', 'revision_required')).toBe(true)
    expect(t('revision_required', 'pending_approval')).toBe(true)
    expect(t('approved', 'published')).toBe(true)
    expect(t('draft', 'published')).toBe(false)
    expect(t('draft', 'approved')).toBe(false)
    expect(t('published', 'draft')).toBe(false)
    expect(MinuteStatus.isEditable('revision_required')).toBe(true)
    expect(MinuteStatus.isEditable('pending_approval')).toBe(false)
  })

  test('late counts as attended', () => {
    expect(AttendanceStatus.countsAsAttended('late')).toBe(true)
  })
})

describe('Policy rapat (Unit/Policies/MeetingPolicyTest)', () => {
  const user = async (...roles) => loadUser(ctx.db, (await createUser({ roles }, ctx)).id)
  const allows = (u, ability, m) => ctx.app.get(Gate).allows(u, ability, m)

  test('admin can view any meeting', async () => {
    expect(await allows(await user('admin'), 'view', await createMeeting({}, ctx))).toBe(true)
  })

  test('peserta can only view meetings they are invited to', async () => {
    const peserta = await user('peserta')
    const invited = await createMeeting({}, ctx)
    await createParticipant(invited, peserta, {}, ctx)
    expect(await allows(peserta, 'view', invited)).toBe(true)
    expect(await allows(peserta, 'view', await createMeeting({}, ctx))).toBe(false)
  })

  test('pimpinan and notulis can view meetings they are assigned to', async () => {
    const pimpinan = await user('pimpinan')
    const notulis = await user('notulis')
    const meeting = await createMeeting({ leader_id: pimpinan.id, minute_taker_id: notulis.id }, ctx)
    expect(await allows(pimpinan, 'view', meeting)).toBe(true)
    expect(await allows(notulis, 'view', meeting)).toBe(true)
    expect(await allows(pimpinan, 'viewAttendance', meeting)).toBe(true)
    expect(await allows(notulis, 'viewAttendance', meeting)).toBe(false)
  })

  test('finalized meetings cannot be updated or cancelled', async () => {
    const admin = await user('admin')
    const completed = await createMeeting({ status: 'completed' }, ctx)
    const cancelled = await createMeeting({ status: 'cancelled' }, ctx)
    expect(await allows(admin, 'update', completed)).toBe(false)
    expect(await allows(admin, 'cancel', cancelled)).toBe(false)
    expect(await allows(admin, 'sendInvitations', cancelled)).toBe(false)
  })

  test('only draft meetings can be deleted', async () => {
    const admin = await user('admin')
    expect(await allows(admin, 'delete', await createMeeting({ status: 'draft' }, ctx))).toBe(true)
    expect(await allows(admin, 'delete', await createMeeting({ status: 'scheduled' }, ctx))).toBe(false)
  })

  test('non-admin cannot manage participants or send invitations', async () => {
    const meeting = await createMeeting({}, ctx)
    for (const role of ['pimpinan', 'notulis', 'peserta']) {
      const u = await user(role)
      expect(await allows(u, 'manageParticipants', meeting)).toBe(false)
      expect(await allows(u, 'sendInvitations', meeting)).toBe(false)
      expect(await allows(u, 'update', meeting)).toBe(false)
    }
  })
})
