import { DateTime } from 'luxon'
import { addMinutes } from '../src/core/dates'
import { MeetingService } from '../src/services/meeting.service'
import { MeetingLinkService } from '../src/services/meeting-link.service'
import { clock, createMeeting, createUser, now, useApp } from './helpers'

const ctx = useApp()

describe('Absen lewat tautan rapat (aturan waktu & konkurensi)', () => {
  let meeting
  let guru
  let other
  const base = (participantId) => `/api/v1/public/meetings/${MeetingLinkService.make('meeting', meeting.id)}/participants/${participantId}`
  const participantOf = async (user) => (await ctx.db.meetingParticipant.findFirst({ where: { user_id: user.id } })).id

  beforeEach(async () => {
    // Rapat 10:00–12:00 WIB besok (03:00–05:00 UTC); absensi 09:30–12:00 WIB.
    const start = DateTime.fromJSDate(now()).setZone('Asia/Jakarta').plus({ days: 1 }).set({ hour: 10, minute: 0, second: 0, millisecond: 0 }).toUTC().toJSDate()
    meeting = await createMeeting(
      { start_at: start, agenda: 'Evaluasi PTS', attendance_open_at: addMinutes(start, -30), attendance_close_at: addMinutes(start, 120), late_tolerance_minutes: 15 },
      ctx,
    )
    // Tanpa NIP & No. HP → tanpa kode verifikasi (kode diuji di meeting-link.test.js).
    guru = await createUser({ roles: ['peserta'], name: 'Guru Satu', nip: null, phone: null }, ctx)
    other = await createUser({ roles: ['peserta'], name: 'Guru Dua', nip: null, phone: null }, ctx)
    await ctx.prisma.transaction(() => ctx.app.get(MeetingService).syncParticipants(meeting, [guru.id], [other.id]))
  })

  test('check-in respects window, uses server time and rejects duplicates', async () => {
    const url = `${base(await participantOf(guru))}/check-in`
    const early = await ctx.agent.post(url)
    expect(early.status).toBe(422)
    expect(early.body.message).toBe('Absensi belum dibuka. Check-in dapat dilakukan mulai pukul 09:30.')

    clock.set(addMinutes(meeting.start_at, 5))
    const res = await ctx.agent.post(url, { checked_in_at: '2000-01-01 00:00' })
    expect(res.status).toBe(200)
    expect(res.body.data.participant.attendance_status).toBe('present')
    expect(res.body.message).toBe('Guru Satu tercatat hadir pukul 10:05.')

    const att = await ctx.db.meetingAttendance.findFirst({ where: { user_id: guru.id } })
    expect(att.checked_in_at.getTime()).toBe(now().getTime())

    const dup = await ctx.agent.post(url)
    expect(dup.status).toBe(409)
    expect(dup.body.message).toBe('Guru Satu sudah absen pukul 10:05.')
  })

  test('concurrent check-ins record exactly one attendance', async () => {
    clock.set(addMinutes(meeting.start_at, 1))
    const url = `${base(await participantOf(guru))}/check-in`
    await ctx.agent.ensureCsrf()
    const results = await Promise.all(Array.from({ length: 5 }, () => ctx.agent.send('post', url, {})))
    expect(results.filter((r) => r.status === 200)).toHaveLength(1)
    expect(results.filter((r) => r.status === 409)).toHaveLength(4)
  })

  test('check-in after tolerance is late and after close is rejected', async () => {
    clock.set(addMinutes(meeting.start_at, 20))
    const late = await ctx.agent.post(`${base(await participantOf(other))}/check-in`)
    expect(late.status).toBe(200)
    expect(late.body.data.participant.attendance_status).toBe('late')
    expect(late.body.message).toBe('Guru Dua tercatat hadir pukul 10:20 (terlambat).')

    clock.set(addMinutes(meeting.end_at, 1))
    ctx.agent.logout() // perangkat lain (cookie perangkat tidak terbawa)
    expect((await ctx.agent.post(`${base(await participantOf(guru))}/check-in`)).status).toBe(422)
  })

  test('cancelled meeting shows status and blocks actions', async () => {
    const admin = await createUser({ roles: ['admin'] }, ctx)
    await ctx.app.get(MeetingService).cancel(meeting, 'Diganti jadwal lain', admin)
    const res = await ctx.agent.get(`/api/v1/public/meetings/${MeetingLinkService.make('meeting', meeting.id)}`)
    expect(res.status).toBe(200)
    expect(res.body.data.meeting.status).toBe('cancelled')
    expect(res.body.data.meeting.cancel_reason).toBe('Diganti jadwal lain')
    const status = await ctx.agent.get(base(await participantOf(guru)))
    expect(status.body.data.confirmation.open).toBe(false)
    expect((await ctx.agent.post(`${base(await participantOf(guru))}/confirm`, { status: 'attending' })).status).toBe(409)
  })
})

describe('Absensi (Feature/Attendance/AttendanceTest)', () => {
  let meeting
  let guru
  let leader

  beforeEach(async () => {
    leader = await createUser({ roles: ['pimpinan'] }, ctx)
    const start = new Date(Math.floor((now().getTime() + 3_600_000) / 60_000) * 60_000)
    meeting = await createMeeting(
      { start_at: start, leader_id: leader.id, attendance_open_at: addMinutes(start, -30), attendance_close_at: addMinutes(start, 120) },
      ctx,
    )
    guru = await createUser({ roles: ['peserta'] }, ctx)
    await ctx.prisma.transaction(() => ctx.app.get(MeetingService).syncParticipants(meeting, [guru.id], []))
  })

  test('logged-in participant confirms and checks in', async () => {
    await ctx.agent.actingAs(guru)
    expect((await ctx.agent.post(`/api/v1/meetings/${meeting.id}/confirm`, { status: 'attending' })).status).toBe(200)

    clock.set(addMinutes(meeting.start_at, -10))
    const res = await ctx.agent.post(`/api/v1/meetings/${meeting.id}/check-in`)
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('present')
    expect((await ctx.agent.post(`/api/v1/meetings/${meeting.id}/check-in`)).status).toBe(409)
    expect((await ctx.db.meetingAttendance.findFirst({ where: { user_id: guru.id } })).method).toBe('account')
  })

  test('non-participant cannot check in', async () => {
    await ctx.agent.actingAsRole('peserta')
    clock.set(meeting.start_at)
    const res = await ctx.agent.post(`/api/v1/meetings/${meeting.id}/check-in`)
    expect(res.status).toBe(403)
    expect(res.body.message).toBe('Anda tidak terdaftar sebagai peserta rapat ini.')
  })

  test('admin corrects attendance with reason and audit', async () => {
    await ctx.agent.actingAsRole('admin')
    const participant = await ctx.db.meetingParticipant.findFirst({ where: { user_id: guru.id } })
    const url = `/api/v1/meetings/${meeting.id}/attendance/${participant.id}/correction`

    const invalid = await ctx.agent.post(url, { status: 'sick' })
    expect(invalid.status).toBe(422)
    expect(invalid.body.errors.reason).toEqual(['The alasan koreksi field is required.'])
    expect((await ctx.agent.post(url, { status: 'sick', reason: 'Surat dokter diserahkan ke TU' })).status).toBe(200)

    const att = await ctx.db.meetingAttendance.findFirst({ where: { user_id: guru.id } })
    expect(att.status).toBe('sick')
    expect(att.correction_reason).toBe('Surat dokter diserahkan ke TU')
    const log = await ctx.db.auditLog.findFirst({ where: { action: 'attendance.corrected' } })
    expect(log.old_values.status).toBe('not_checked_in')
    expect(log.new_values.status).toBe('sick')

    // Setelah dikoreksi "sakit", peserta tidak bisa check-in sendiri.
    await ctx.agent.actingAs(guru)
    clock.set(meeting.start_at)
    const res = await ctx.agent.post(`/api/v1/meetings/${meeting.id}/check-in`)
    expect(res.status).toBe(409)
    expect(res.body.message).toBe('Kehadiran Anda sudah dicatat Admin sebagai "Sakit".')
  })

  test('attendance recap and access', async () => {
    await ctx.agent.actingAs(leader)
    const res = await ctx.agent.get(`/api/v1/meetings/${meeting.id}/attendance`)
    expect(res.status).toBe(200)
    expect(res.body.data.recap.total).toBe(2)
    expect(res.body.data.recap.required).toBe(2)
    expect(res.body.data.recap.by_status.not_checked_in).toBe(2)

    await ctx.agent.actingAs(guru)
    expect((await ctx.agent.get(`/api/v1/meetings/${meeting.id}/attendance`)).status).toBe(403)
    const mine = await ctx.db.meetingParticipant.findFirst({ where: { user_id: guru.id } })
    expect((await ctx.agent.post(`/api/v1/meetings/${meeting.id}/attendance/${mine.id}/correction`, { status: 'present', reason: 'saya hadir' })).status).toBe(403)
  })
})
