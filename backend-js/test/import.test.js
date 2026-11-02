import ExcelJS from 'exceljs'
import bcrypt from 'bcryptjs'
import { seedMasterData } from '../src/database/seeders'
import { MeetingService } from '../src/services/meeting.service'
import { createMeeting, createUser, useApp } from './helpers'

const ctx = useApp()

const csv = (lines) => ({ name: 'peserta.csv', buffer: Buffer.from(lines.join('\n')) })
async function xlsx(rows) {
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet('Peserta')
  rows.forEach((r) => sheet.addRow(r))
  return { name: 'peserta.xlsx', buffer: Buffer.from(await book.xlsx.writeBuffer()) }
}
const upload = (file, password = 'Smam1ta2026') => ctx.agent.post('/api/v1/users/import', { password }, { files: { file } })

beforeEach(async () => {
  await seedMasterData(ctx.prisma)
})

describe('Impor peserta', () => {
  test('template Excel bisa diunduh dan berisi kolom serta daftar kategori', async () => {
    await ctx.agent.actingAsRole('admin')
    const res = await ctx.agent.get('/api/v1/users/import-template', { binary: true })
    expect(res.status).toBe(200)
    expect(res.headers['content-disposition']).toContain('template-impor-peserta.xlsx')
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(res.body)
    expect(book.worksheets[0].getRow(1).values.slice(1)).toEqual(['Nama', 'Email', 'No WhatsApp', 'NIP', 'Kategori', 'Bidang'])
    const kategori = book.getWorksheet('Kategori').getColumn(1).values.slice(2)
    expect(kategori).toEqual(expect.arrayContaining(['Wakil Kepala Sekolah', 'Guru', 'Staf', 'Karyawan']))
  })

  test('impor CSV membuat akun peserta per kategori dengan kata sandi awal yang sama', async () => {
    await ctx.agent.actingAsRole('admin')
    const res = await upload(
      csv([
        'Nama;Email;No WhatsApp;NIP;Kategori;Bidang',
        'Ahmad Fauzi;ahmad@smam1ta.sch.id;0812-3456-7890;1987;Guru;Dewan Guru',
        '"Siti Aminah, S.E.";siti@smam1ta.sch.id;;;staff;Tata Usaha',
        'Budi Santoso;budi@smam1ta.sch.id;081355512345;;Waka;',
        'Joko Susilo;joko@smam1ta.sch.id;;;Karyawan;',
        ';;;;;',
      ]),
    )
    expect(res.status).toBe(201)
    expect(res.body.message).toBe('4 peserta berhasil diimpor.')

    const users = await ctx.db.user.findMany({ include: { position: true, department: true, roles: { include: { role: true } } }, orderBy: { id: 'asc' } })
    const imported = users.filter((u) => u.email.endsWith('@smam1ta.sch.id'))
    expect(imported.map((u) => [u.name, u.position.name])).toEqual([
      ['Ahmad Fauzi', 'Guru'],
      ['Siti Aminah, S.E.', 'Staf'],
      ['Budi Santoso', 'Wakil Kepala Sekolah'],
      ['Joko Susilo', 'Karyawan'],
    ])
    expect(imported[0].phone).toBe('6281234567890')
    expect(imported[0].nip).toBe('1987')
    expect(imported[0].department.name).toBe('Dewan Guru')
    expect(imported.every((u) => u.roles.map((r) => r.role.name).join() === 'peserta')).toBe(true)
    expect(await bcrypt.compare('Smam1ta2026', imported[3].password)).toBe(true)
    expect(await ctx.db.auditLog.count({ where: { action: 'users.imported' } })).toBe(1)

    // Akun hasil impor bisa langsung login dengan kata sandi awal.
    ctx.agent.logout()
    expect((await ctx.agent.post('/api/v1/auth/login', { email: 'joko@smam1ta.sch.id', password: 'Smam1ta2026' })).status).toBe(200)
  })

  test('impor Excel (.xlsx) dengan email berupa hyperlink', async () => {
    await ctx.agent.actingAsRole('admin')
    const file = await xlsx([
      ['Nama', 'Email', 'Kategori'],
      ['Dewi Lestari', { text: 'dewi@smam1ta.sch.id', hyperlink: 'mailto:dewi@smam1ta.sch.id' }, 'Guru'],
    ])
    const res = await upload(file)
    expect(res.status).toBe(201)
    expect((await ctx.db.user.findFirst({ where: { email: 'dewi@smam1ta.sch.id' } })).name).toBe('Dewi Lestari')
  })

  test('peserta tanpa email diimpor dengan alamat pengganti yang tidak dapat dipakai login', async () => {
    await ctx.agent.actingAsRole('admin')
    const res = await upload(csv(['Nama,Email,Kategori', 'Pak Joko,,Karyawan', 'Bu Sri,,Guru']))
    expect(res.status).toBe(201)
    const users = await ctx.db.user.findMany({ where: { name: { in: ['Pak Joko', 'Bu Sri'] } }, orderBy: { id: 'asc' } })
    expect(users.map((u) => u.email)).toEqual([
      expect.stringMatching(/^pak-joko\.[a-z0-9]{6}@tanpa-email\.invalid$/),
      expect.stringMatching(/^bu-sri\.[a-z0-9]{6}@tanpa-email\.invalid$/),
    ])
    // Tanpa kolom Email sama sekali juga diterima.
    expect((await upload(csv(['Nama;Kategori', 'Pak Udin;Karyawan']))).status).toBe(201)

    ctx.agent.logout()
    const login = await ctx.agent.post('/api/v1/auth/login', { email: users[0].email, password: 'Smam1ta2026' })
    expect(login.status).toBe(422)
    expect(login.body.errors.email).toEqual(['Email atau kata sandi tidak sesuai.'])
  })

  test('baris bermasalah dilaporkan dan tidak ada yang disimpan (semua atau tidak sama sekali)', async () => {
    await ctx.agent.actingAsRole('admin')
    await createUser({ email: 'ada@smam1ta.sch.id' }, ctx)
    const before = await ctx.db.user.count()
    const res = await upload(
      csv([
        'Nama,Email,Kategori,No WhatsApp',
        'Benar Satu,benar@smam1ta.sch.id,Guru,',
        'Ganda,ada@smam1ta.sch.id,Guru,',
        'Kategori Salah,salah@smam1ta.sch.id,Satpam,',
        'Duplikat,benar@smam1ta.sch.id,Staf,abc',
      ]),
    )
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('import_invalid')
    expect(res.body.message).toBe('3 baris perlu diperbaiki. Belum ada peserta yang diimpor.')
    expect(res.body.valid_count).toBe(1)
    expect(res.body.rows).toEqual([
      { row: 3, name: 'Ganda', errors: ['Email ada@smam1ta.sch.id sudah terdaftar.'] },
      { row: 4, name: 'Kategori Salah', errors: [expect.stringMatching(/^Kategori "Satpam" tidak dikenal\. Pilih: .*Guru.*Karyawan/)] },
      {
        row: 5,
        name: 'Duplikat',
        errors: ['Email benar@smam1ta.sch.id sama dengan baris 2.', 'No WhatsApp "abc" hanya boleh berisi angka, spasi, tanda + atau -.'],
      },
    ])
    expect(await ctx.db.user.count()).toBe(before)
  })

  test('kolom wajib, format berkas, dan kata sandi awal divalidasi', async () => {
    await ctx.agent.actingAsRole('admin')
    let res = await upload(csv(['Nama,Telepon', 'A,0812']))
    expect(res.status).toBe(422)
    expect(res.body.message).toBe('Kolom wajib tidak ditemukan: Kategori. Gunakan template impor.')

    res = await ctx.agent.post('/api/v1/users/import', { password: 'Smam1ta2026' }, { files: { file: { name: 'foto.png', buffer: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex') } } })
    expect(res.status).toBe(422)
    expect(res.body.errors.format).toEqual(['Berkas harus Excel (.xlsx) atau CSV (.csv). Gunakan template impor.'])

    res = await upload(csv(['Nama,Email,Kategori', 'A,a@smam1ta.sch.id,Guru']), 'pendek')
    expect(res.status).toBe(422)
    expect(res.body.errors.password[0]).toBe('The kata sandi awal field must be at least 8 characters.')
  })

  test('hanya Admin yang boleh mengimpor', async () => {
    await ctx.agent.actingAsRole('pimpinan')
    expect((await upload(csv(['Nama,Email,Kategori', 'A,a@x.id,Guru']))).status).toBe(403)
    expect((await ctx.agent.get('/api/v1/users/import-template')).status).toBe(403)
  })
})

describe('Pembeda kategori', () => {
  test('filter kategori di daftar pengguna dan pilihan peserta rapat (tanpa batas 30)', async () => {
    await ctx.agent.actingAsRole('admin')
    const guru = await ctx.db.position.findUnique({ where: { code: 'GURU' } })
    const staf = await ctx.db.position.findUnique({ where: { code: 'STAF' } })
    for (let i = 0; i < 35; i++) await createUser({ name: `Guru ${i}`, position_id: guru.id }, ctx)
    await createUser({ name: 'Staf Satu', position_id: staf.id }, ctx)

    const options = await ctx.agent.get(`/api/v1/users/options?position_id=${guru.id}`)
    expect(options.body.data).toHaveLength(35)
    expect(options.body.data.every((u) => u.position === 'Guru')).toBe(true)

    const list = await ctx.agent.get(`/api/v1/users?position_id=${staf.id}`)
    expect(list.body.data.map((u) => u.name)).toEqual(['Staf Satu'])
  })

  test('rekap absensi rapat memuat kehadiran per kategori', async () => {
    await ctx.agent.actingAsRole('admin')
    const [waka, guru] = await Promise.all(['WAKA', 'GURU'].map((code) => ctx.db.position.findUnique({ where: { code } })))
    const w = await createUser({ position_id: waka.id }, ctx)
    const g1 = await createUser({ position_id: guru.id }, ctx)
    const g2 = await createUser({ position_id: guru.id }, ctx)
    const meeting = await createMeeting({ leader_id: w.id }, ctx)
    await ctx.prisma.transaction(() => ctx.app.get(MeetingService).syncParticipants(meeting, [g1.id, g2.id], []))
    await ctx.db.meetingAttendance.updateMany({ where: { meeting_id: meeting.id, user_id: g1.id }, data: { status: 'present' } })

    const res = await ctx.agent.get(`/api/v1/meetings/${meeting.id}/attendance`)
    expect(res.body.data.recap.by_position).toEqual([
      { position: 'Wakil Kepala Sekolah', total: 1, attended: 0, late: 0, excused: 0, absent: 1, rate: 0 },
      { position: 'Guru', total: 2, attended: 1, late: 0, excused: 0, absent: 1, rate: 50 },
    ])
    const xlsxRes = await ctx.agent.get(`/api/v1/meetings/${meeting.id}/attendance/export?format=xlsx`, { binary: true })
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(xlsxRes.body)
    expect(book.getWorksheet('Per kategori').getRow(3).values.slice(1)).toEqual(['Guru', 2, 1, 0, 0, 1, 50])
  })
})
