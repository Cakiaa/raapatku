import ExcelJS from 'exceljs'
import { config } from '../src/config'
import { addMinutes } from '../src/core/dates'
import { MeetingLinkService } from '../src/services/meeting-link.service'
import { clock, createMeeting, createParticipant, createUser, now, useApp } from './helpers'

const ctx = useApp()

const tokenOf = (url) => url.split('/').pop()

describe('Hanya satu Admin yang dapat login', () => {
  beforeEach(() => {
    config.rapatku.admin_only_login = true
  })

  test('admin can log in, other roles are rejected', async () => {
    await createUser({ roles: ['admin'], email: 'admin@sekolah.test' }, ctx)
    await createUser({ roles: ['pimpinan'], email: 'kepsek@sekolah.test' }, ctx)

    const denied = await ctx.agent.post('/api/v1/auth/login', { email: 'kepsek@sekolah.test', password: 'password' })
    expect(denied.status).toBe(422)
    expect(denied.body.errors.email[0]).toContain('Hanya Admin')

    const ok = await ctx.agent.post('/api/v1/auth/login', { email: 'admin@sekolah.test', password: 'password' })
    expect(ok.status).toBe(200)
  })

  test('principal and vice principals (by position) can log in, members cannot', async () => {
    const ks = await ctx.db.position.create({ data: { name: 'Kepala Sekolah', code: 'KS', level: 1 } })
    const waka = await ctx.db.position.create({ data: { name: 'Wakil Kepala Sekolah', code: 'WK', level: 2 } })
    const guru = await ctx.db.position.create({ data: { name: 'Guru', code: 'GR', level: 10 } })
    await createUser({ roles: ['pimpinan'], email: 'kepsek@sekolah.test', position_id: ks.id }, ctx)
    await createUser({ roles: ['peserta'], email: 'waka@sekolah.test', position_id: waka.id }, ctx)
    await createUser({ roles: ['peserta'], email: 'guru@sekolah.test', position_id: guru.id }, ctx)

    expect((await ctx.agent.post('/api/v1/auth/login', { email: 'kepsek@sekolah.test', password: 'password' })).status).toBe(200)
    expect((await ctx.agent.get('/api/v1/auth/me')).status).toBe(200)
    ctx.agent.logout()
    expect((await ctx.agent.post('/api/v1/auth/login', { email: 'waka@sekolah.test', password: 'password' })).status).toBe(200)
    ctx.agent.logout()
    const denied = await ctx.agent.post('/api/v1/auth/login', { email: 'guru@sekolah.test', password: 'password' })
    expect(denied.status).toBe(422)
    expect(denied.body.errors.email[0]).toContain('Wakil Kepala Sekolah')
  })

  test('existing non-admin session is cut off', async () => {
    await ctx.agent.actingAsRole('peserta')
    const res = await ctx.agent.get('/api/v1/auth/me')
    expect(res.status).toBe(401)
    expect(res.body.code).toBe('admin_only')
  })

  test('a second admin cannot be created', async () => {
    await ctx.agent.actingAsRole('admin')
    const res = await ctx.agent.post('/api/v1/users', {
      name: 'Admin Kedua', email: 'admin2@sekolah.test', password: 'rahasia123', roles: ['admin'],
    })
    expect(res.status).toBe(422)
    expect(res.body.message).toContain('satu Admin')
  })
})

describe('Tautan rapat & absen mandiri', () => {
  let admin
  let meeting
  let budi
  let siti

  beforeEach(async () => {
    config.rapatku.admin_only_login = true
    admin = await createUser({ roles: ['admin'] }, ctx)
    const start = addMinutes(now(), 10)
    meeting = await createMeeting({ start_at: start, attendance_open_at: addMinutes(start, -30), created_by: admin.id }, ctx)
    budi = await createParticipant(meeting, await createUser({ name: 'Budi Santoso', nip: '031', phone: '6281234565678' }, ctx), {}, ctx)
    siti = await createParticipant(meeting, await createUser({ name: 'Siti Aminah', nip: null, phone: '6285711112222' }, ctx), {}, ctx)
  })

  test('admin sees one share link; anyone with it sees the invitation and participant names', async () => {
    await ctx.agent.actingAs(admin)
    const detail = await ctx.agent.get(`/api/v1/meetings/${meeting.id}`)
    const shareUrl = detail.body.data.share_url
    expect(shareUrl).toMatch(/^http:\/\/localhost:5173\/rapat\/\d+-[0-9a-f]{32}$/)

    ctx.agent.logout()
    const res = await ctx.agent.get(`/api/v1/public/meetings/${tokenOf(shareUrl)}`)
    expect(res.status).toBe(200)
    expect(res.body.data.meeting.title).toBe(meeting.title)
    expect(res.body.data.participants.map((p) => p.name)).toEqual(['Budi Santoso', 'Siti Aminah'])
    // Tidak membocorkan kontak peserta.
    expect(res.text).not.toContain('628')
  })

  test('forged or draft links are rejected', async () => {
    expect((await ctx.agent.get(`/api/v1/public/meetings/${meeting.id}-${'0'.repeat(32)}`)).status).toBe(404)
    // Tanda tangan untuk tujuan lain tidak berlaku sebagai tautan rapat.
    expect((await ctx.agent.get(`/api/v1/public/meetings/${MeetingLinkService.make('other', meeting.id)}`)).status).toBe(404)

    await ctx.db.meeting.update({ where: { id: meeting.id }, data: { status: 'draft' } })
    expect((await ctx.agent.get(`/api/v1/public/meetings/${MeetingLinkService.make('meeting', meeting.id)}`)).status).toBe(404)
  })

  const base = (participant) => `/api/v1/public/meetings/${MeetingLinkService.make('meeting', meeting.id)}/participants/${participant.id}`

  test('participant checks in by themselves with a verification code, once', async () => {
    const before = await ctx.agent.get(base(budi))
    expect(before.status).toBe(200)
    expect(before.body.data.needs_code).toBe(true)
    expect(before.body.data.can_check_in).toBe(true)
    // Kode tidak pernah dikirim ke browser.
    expect(before.text).not.toContain('5678')

    const noCode = await ctx.agent.post(`${base(budi)}/check-in`)
    expect(noCode.status).toBe(422)
    const wrong = await ctx.agent.post(`${base(budi)}/check-in`, { code: '9999' })
    expect(wrong.status).toBe(422)
    expect(wrong.body.message).toContain('Kode verifikasi salah')

    // NIP utuh atau 4 digit terakhir No. HP diterima.
    const res = await ctx.agent.post(`${base(budi)}/check-in`, { code: '031' })
    expect(res.status).toBe(200)
    expect(res.body.message).toContain('Budi Santoso tercatat hadir')
    expect(res.body.data.participant.attendance_status).toBe('present')

    const again = await ctx.agent.post(`${base(budi)}/check-in`, { code: '5678' })
    expect(again.status).toBe(409)
    expect(again.body.message).toContain('Budi Santoso sudah absen')
    expect((await ctx.db.meetingAttendance.findUnique({ where: { meeting_participant_id: budi.id } })).method).toBe('qr')
  })

  test('one device can only check in one participant per meeting', async () => {
    expect((await ctx.agent.post(`${base(budi)}/check-in`, { code: '5678' })).status).toBe(200)
    const other = await ctx.agent.post(`${base(siti)}/check-in`, { code: '2222' })
    expect(other.status).toBe(409)
    expect(other.body.message).toContain('Perangkat ini sudah dipakai absen atas nama Budi Santoso')
    expect((await ctx.agent.get(base(siti))).body.data.device_used_by_other).toBe(true)
    expect(await ctx.db.meetingAttendance.findUnique({ where: { meeting_participant_id: siti.id } })).toBeNull()
  })

  test('wrong codes are locked after repeated attempts', async () => {
    for (let i = 0; i < 10; i++) await ctx.agent.post(`${base(siti)}/check-in`, { code: '0000' })
    const locked = await ctx.agent.post(`${base(siti)}/check-in`, { code: '2222' })
    expect(locked.status).toBe(429)
    expect(locked.body.message).toContain('Terlalu banyak kode salah')
  })

  test('participant confirms planned attendance (RSVP)', async () => {
    const res = await ctx.agent.post(`${base(siti)}/confirm`, { status: 'not_attending', note: 'Dinas luar', code: '2222' })
    expect(res.status).toBe(200)
    expect(res.body.data.participant.confirmation_status).toBe('not_attending')
    expect((await ctx.db.meetingParticipant.findUnique({ where: { id: siti.id } })).confirmation_note).toBe('Dinas luar')
    expect((await ctx.agent.post(`${base(siti)}/confirm`, { status: 'attending', code: '1111' })).status).toBe(422)
  })

  test('participant without NIP or phone needs no code', async () => {
    const tamu = await createParticipant(meeting, await createUser({ name: 'Tamu', nip: null, phone: null }, ctx), {}, ctx)
    expect((await ctx.agent.get(base(tamu))).body.data.needs_code).toBe(false)
    expect((await ctx.agent.post(`${base(tamu)}/check-in`)).status).toBe(200)
  })

  test('participant of another meeting cannot be used', async () => {
    const other = await createMeeting({}, ctx)
    const stranger = await createParticipant(other, await createUser({}, ctx), {}, ctx)
    expect((await ctx.agent.get(base(stranger))).status).toBe(404)
    expect((await ctx.agent.post(`${base(stranger)}/check-in`)).status).toBe(404)
  })

  describe('tanda tangan digital', () => {
    const SIGN = 'M20 100L40 60L60 110L80 50L100 105L130 70L160 90L200 80L240 95'

    beforeEach(() => {
      config.rapatku.attendance_signature = true
    })

    test('check-in requires a drawn signature, which appears on the attendance sheet', async () => {
      expect((await ctx.agent.get(base(budi))).body.data.needs_signature).toBe(true)

      const none = await ctx.agent.post(`${base(budi)}/check-in`, { code: '5678' })
      expect(none.status).toBe(422)
      expect(none.body.errors.signature).toBeDefined()

      const res = await ctx.agent.post(`${base(budi)}/check-in`, { code: '5678', signature: SIGN })
      expect(res.status).toBe(200)
      // Tanda tangan tidak dikirim balik lewat tautan publik.
      expect(res.text).not.toContain(SIGN)
      expect((await ctx.db.meetingAttendance.findUnique({ where: { meeting_participant_id: budi.id } })).signature).toBe(SIGN)

      await ctx.agent.actingAs(admin)
      const sheet = await ctx.agent.get(`/api/v1/meetings/${meeting.id}/attendance-sheet`)
      const rows = Object.fromEntries(sheet.body.data.rows.map((r) => [r.name, r.signature]))
      expect(rows).toEqual({ 'Budi Santoso': SIGN, 'Siti Aminah': null })
    })

    test('rejects scribbles that are too small, out of bounds, or not plain path data', async () => {
      for (const signature of [
        'M10 10L12 12L11 13L12 11L10 12L11 11L12 12L13 13', // titik kecil
        'M20 100L40 60L60 110L80 50L100 105L130 70L160 90L999 80', // keluar kanvas
        'M20 100L40 60"/><script>alert(1)</script>',
        'M20 100L40 60L60 110',
      ]) {
        const res = await ctx.agent.post(`${base(budi)}/check-in`, { code: '5678', signature })
        expect(res.status).toBe(422)
      }
      expect((await ctx.db.meetingAttendance.findUnique({ where: { meeting_participant_id: budi.id } }))?.checked_in_at ?? null).toBeNull()
    })

    test('can be turned off', async () => {
      config.rapatku.attendance_signature = false
      expect((await ctx.agent.get(base(budi))).body.data.needs_signature).toBe(false)
      expect((await ctx.agent.post(`${base(budi)}/check-in`, { code: '5678' })).status).toBe(200)
    })
  })

  test('check-in before attendance opens is refused', async () => {
    clock.set(addMinutes(now(), -60))
    const res = await ctx.agent.post(`${base(budi)}/check-in`, { code: '031' })
    expect(res.status).toBe(422)
    expect(res.body.message).toContain('Absensi belum dibuka')
  })

  test('invitation letter has an official number, nature and signer', async () => {
    const kepsek = await ctx.db.position.create({ data: { name: 'Kepala Sekolah', code: 'KS', level: 1 } })
    await createUser({ name: 'Drs. Kepala', position_id: kepsek.id }, ctx)
    await ctx.db.meeting.update({ where: { id: meeting.id }, data: { letter_nature: 'penting', letter_attachment: '1 berkas' } })
    const res = await ctx.agent.get(`/api/v1/public/meetings/${MeetingLinkService.make('meeting', meeting.id)}`)
    const letter = res.body.data.letter
    expect(letter.number).toMatch(/^\d+\/UND\/[IVX]+\/\d{4}$/)
    expect(letter.nature).toBe('Penting')
    expect(letter.attachment).toBe('1 berkas')
    expect(letter.signer).toMatchObject({ name: 'Drs. Kepala', title: 'Kepala Sekolah Sekolah Uji' })

    await ctx.db.meeting.update({ where: { id: meeting.id }, data: { letter_number: '012/IV.4.AU/F/2026' } })
    const custom = await ctx.agent.get(`/api/v1/public/meetings/${MeetingLinkService.make('meeting', meeting.id)}`)
    expect(custom.body.data.letter.number).toBe('012/IV.4.AU/F/2026')
  })
})

describe('Notulensi saat hanya Admin yang login', () => {
  test('admin can approve minutes on behalf of the meeting leader', async () => {
    config.rapatku.admin_only_login = true
    const admin = await createUser({ roles: ['admin'] }, ctx)
    const meeting = await createMeeting({ created_by: admin.id, status: 'completed' }, ctx)
    const minute = await ctx.db.meetingMinute.create({
      data: { meeting_id: meeting.id, minute_taker_id: admin.id, status: 'pending_approval', discussion_summary: 'Ringkasan' },
    })
    await ctx.agent.actingAs(admin)
    const res = await ctx.agent.post(`/api/v1/minutes/${minute.id}/approve`)
    expect(res.status).toBe(200)
    expect((await ctx.db.meetingMinute.findUnique({ where: { id: minute.id } })).status).toBe('approved')
  })
})

describe('Tamu rapat', () => {
  test('admin adds an external guest without account or email', async () => {
    await ctx.agent.actingAsRole('admin')
    const res = await ctx.agent.post('/api/v1/users/guests', { name: 'H. Ahmad', organization: 'Komite Sekolah', phone: '0812 3456 7890' })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ name: 'H. Ahmad (Komite Sekolah)', position: 'Tamu' })
    const guest = await ctx.db.user.findUnique({ where: { id: BigInt(res.body.data.id) }, include: { position: true } })
    expect(guest.position.name).toBe('Tamu')
    expect(guest.phone).toBe('6281234567890')
    // Tamu tidak dapat login (tanpa email nyata & bukan Admin).
    ctx.agent.logout()
    expect((await ctx.agent.post('/api/v1/auth/login', { email: guest.email, password: 'x' })).status).toBe(422)
  })
})

describe('Daftar hadir cetak', () => {
  test('admin gets a printable attendance sheet sorted by position', async () => {
    config.rapatku.admin_only_login = true
    const admin = await createUser({ roles: ['admin'] }, ctx)
    const guru = await ctx.db.position.create({ data: { name: 'Guru', code: 'GR', level: 10 } })
    const ks = await ctx.db.position.create({ data: { name: 'Kepala Sekolah', code: 'KS', level: 1 } })
    const meeting = await createMeeting({ created_by: admin.id }, ctx)
    await createParticipant(meeting, await createUser({ name: 'Zainal', position_id: guru.id }, ctx), {}, ctx)
    await createParticipant(meeting, await createUser({ name: 'Kepala', position_id: ks.id }, ctx), {}, ctx)
    await ctx.agent.actingAs(admin)
    const res = await ctx.agent.get(`/api/v1/meetings/${meeting.id}/attendance-sheet`)
    expect(res.status).toBe(200)
    expect(res.body.data.rows.map((r) => r.name)).toEqual(['Kepala', 'Zainal'])
    expect(res.body.data.letter.signer.name).toBe('Kepala')
    expect(res.body.data.recap.total).toBe(2)
  })
})

describe('Ekspor absensi', () => {
  test('excel memuat jam hadir, cara absen, dan catatan konfirmasi (termasuk tamu)', async () => {
    config.rapatku.admin_only_login = true
    const admin = await createUser({ roles: ['admin'] }, ctx)
    const start = addMinutes(now(), 5)
    const meeting = await createMeeting({ start_at: start, attendance_open_at: addMinutes(start, -30), created_by: admin.id }, ctx)
    await ctx.agent.actingAs(admin)
    const guest = (await ctx.agent.post('/api/v1/users/guests', { name: 'H. Ahmad', organization: 'Komite' })).body.data
    const p = await createParticipant(meeting, await ctx.db.user.findUnique({ where: { id: BigInt(guest.id) } }), { confirmation_note: 'Datang terlambat' }, ctx)

    ctx.agent.logout()
    expect((await ctx.agent.post(`/api/v1/public/meetings/${MeetingLinkService.make('meeting', meeting.id)}/participants/${p.id}/check-in`)).status).toBe(200)

    await ctx.agent.actingAs(admin)
    const res = await ctx.agent.get(`/api/v1/meetings/${meeting.id}/attendance/export?format=xlsx`, { binary: true })
    expect(res.status).toBe(200)
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(res.body)
    const sheet = book.getWorksheet('Absensi')
    const rows = []
    sheet.eachRow((row) => rows.push(row.values.slice(1).map(String)))
    expect(rows.some((r) => r.includes('Cara absen'))).toBe(true)
    const guestRow = rows.find((r) => r.includes('H. Ahmad (Komite)'))
    expect(guestRow).toEqual(expect.arrayContaining(['Tamu', 'Hadir', 'Tautan/QR rapat', 'Konfirmasi: Datang terlambat']))
  })
})
