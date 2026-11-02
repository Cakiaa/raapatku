import { DateTime } from 'luxon'
import { config } from '../config'
import { addDays, addMinutes, dateOnly, now } from '../core/dates'
import { permissions, roles } from '../permissions'
import { hashPassword } from '../services/user.service'
import { AttendanceStatus } from '../enums'

/** Idempoten: aman dijalankan berulang saat permission baru ditambahkan di src/permissions.js. */
export async function seedRolesAndPermissions(prisma) {
  await prisma.transaction(async () => {
    const db = prisma.db
    const roleIds = {}
    for (const [name, def] of Object.entries(roles)) {
      const role = await db.role.upsert({ where: { name }, create: { name, ...def }, update: def })
      roleIds[name] = role.id
    }
    const assignments = Object.fromEntries(Object.keys(roles).map((r) => [r, []]))
    for (const [name, [display, group, roleNames]] of Object.entries(permissions)) {
      const permission = await db.permission.upsert({
        where: { name },
        create: { name, display_name: display, group },
        update: { display_name: display, group },
      })
      for (const r of roleNames) assignments[r].push(permission.id)
    }
    for (const [name, ids] of Object.entries(assignments)) {
      await db.permissionRole.deleteMany({ where: { role_id: roleIds[name], permission_id: { notIn: ids.length ? ids : [0] } } })
      const current = await db.permissionRole.findMany({ where: { role_id: roleIds[name] }, select: { permission_id: true } })
      const missing = ids.filter((id) => !current.some((c) => c.permission_id === id))
      if (missing.length) await db.permissionRole.createMany({ data: missing.map((permission_id) => ({ permission_id, role_id: roleIds[name] })) })
    }
  })
}

export async function seedMasterData(prisma) {
  const db = prisma.db
  const departments = [
    ['PIMP', 'Pimpinan Sekolah'],
    ['KUR', 'Bidang Kurikulum'],
    ['KES', 'Bidang Kesiswaan'],
    ['SARPRAS', 'Bidang Sarana Prasarana'],
    ['HUMAS', 'Bidang Hubungan Masyarakat'],
    ['TU', 'Tata Usaha'],
    ['GURU', 'Dewan Guru'],
  ]
  for (const [code, name] of departments) await db.department.upsert({ where: { code }, create: { code, name }, update: { name } })
  const positions = [
    ['KS', 'Kepala Sekolah', 1],
    ['WAKA', 'Wakil Kepala Sekolah', 2],
    ['KATU', 'Kepala Tata Usaha', 3],
    ['GURU', 'Guru', 10],
    ['STAF', 'Staf', 20],
    ['KRY', 'Karyawan', 30],
  ]
  for (const [code, name, level] of positions) await db.position.upsert({ where: { code }, create: { code, name, level }, update: { name, level } })
}

/**
 * Akun demo untuk development. JANGAN dijalankan di produksi.
 * Kata sandi semua akun demo: "password".
 */
export async function seedDemoUsers(prisma) {
  const db = prisma.db
  const dept = async (code) => (await db.department.findUnique({ where: { code } }))?.id ?? null
  const pos = async (code) => (await db.position.findUnique({ where: { code } }))?.id ?? null
  const accounts = [
    ['Admin RapatKu', 'admin@rapatku.test', '6281200000001', 'TU', 'STAF', ['admin']],
    ['Dra. Siti Rahmawati', 'kepsek@rapatku.test', '6281200000002', 'PIMP', 'KS', ['pimpinan']],
    ['Budi Santoso, S.Pd.', 'waka@rapatku.test', '6281200000003', 'KUR', 'WAKA', ['pimpinan', 'peserta']],
    ['Rina Kartika, S.Pd.', 'notulis@rapatku.test', '6281200000004', 'TU', 'STAF', ['notulis', 'peserta']],
    ['Ahmad Fauzi, S.Pd.', 'guru1@rapatku.test', '6281200000005', 'GURU', 'GURU', ['peserta']],
    ['Dewi Lestari, S.Si.', 'guru2@rapatku.test', '6281200000006', 'GURU', 'GURU', ['peserta']],
    ['Yusuf Hidayat, S.Kom.', 'guru3@rapatku.test', '6281200000007', 'GURU', 'GURU', ['peserta']],
  ]
  const password = await hashPassword('password')
  for (const [name, email, phone, d, p, roleNames] of accounts) {
    const attrs = { name, phone, department_id: await dept(d), position_id: await pos(p), password, is_active: true, email_verified_at: now() }
    const user = await db.user.upsert({ where: { email }, create: { email, ...attrs }, update: attrs })
    const roleRows = await db.role.findMany({ where: { name: { in: roleNames } } })
    await db.roleUser.deleteMany({ where: { user_id: user.id } })
    await db.roleUser.createMany({ data: roleRows.map((r) => ({ role_id: r.id, user_id: user.id })) })
  }
}

/** Data rapat contoh agar dashboard dapat dicoba. Tanggal relatif terhadap hari ini. */
export async function seedDemoMeetings(prisma) {
  const db = prisma.db
  if (await db.meeting.count()) return
  const tz = config.rapatku.timezone
  const today = DateTime.fromJSDate(now()).setZone(tz).startOf('day')
  const u = async (email) => db.user.findUniqueOrThrow({ where: { email } })
  const admin = await u('admin@rapatku.test')
  const kepsek = await u('kepsek@rapatku.test')
  const waka = await u('waka@rapatku.test')
  const notulis = await u('notulis@rapatku.test')
  const guru = await db.user.findMany({ where: { email: { in: ['guru1@rapatku.test', 'guru2@rapatku.test', 'guru3@rapatku.test'] } }, orderBy: { id: 'asc' } })

  // [judul, kategori, hari dari sekarang, jam mulai, durasi menit, tipe, status]
  const plans = [
    ['Rapat Kerja Awal Tahun Ajaran', 'rapat_dinas', -95, 8, 180, 'offline', 'completed'],
    ['Evaluasi Penerimaan Peserta Didik Baru', 'evaluasi', -70, 9, 120, 'hybrid', 'completed'],
    ['Koordinasi Kegiatan Agustusan', 'koordinasi', -60, 13, 90, 'offline', 'completed'],
    ['Rapat Komite Sekolah', 'rapat_komite', -45, 9, 120, 'offline', 'cancelled'],
    ['Persiapan Penilaian Tengah Semester', 'rapat_guru', -20, 13, 120, 'offline', 'completed'],
    ['Koordinasi Bidang Kesiswaan', 'koordinasi', -6, 10, 60, 'online', 'completed'],
    ['Rapat Dewan Guru Bulanan', 'rapat_guru', 0, 13, 120, 'hybrid', 'scheduled'],
    ['Pembahasan Program Literasi', 'koordinasi', 3, 9, 90, 'online', 'scheduled'],
    ['Rapat Persiapan Akreditasi', 'rapat_dinas', 8, 8, 180, 'offline', 'scheduled'],
    ['Evaluasi Sarana Prasarana', 'evaluasi', 15, 10, 120, 'offline', 'draft'],
  ]

  await prisma.transaction(async () => {
    for (const [i, [title, category, day, hour, minutes, type, status]] of plans.entries()) {
      const startLocal = today.plus({ days: day }).set({ hour, minute: 0 })
      const start = startLocal.toUTC().toJSDate()
      const end = addMinutes(start, minutes)
      const meeting = await db.meeting.create({
        data: {
          code: `RPT-${startLocal.toFormat('yyyyMM')}-${String(i + 1).padStart(4, '0')}`,
          title,
          category,
          agenda: `1. Pembukaan\n2. Pembahasan ${title}\n3. Penutup`,
          start_at: start,
          end_at: end,
          timezone: tz,
          type,
          online_platform: type !== 'offline' ? 'Google Meet' : null,
          online_link: type !== 'offline' ? `https://meet.google.com/demo-rapat-${i + 1}` : null,
          location: type !== 'online' ? 'Gedung Utama' : null,
          room: type !== 'online' ? 'Ruang Rapat Utama' : null,
          leader_id: kepsek.id,
          moderator_id: waka.id,
          minute_taker_id: notulis.id,
          attendance_open_at: addMinutes(start, -30),
          attendance_close_at: end,
          status,
          cancelled_at: status === 'cancelled' ? addDays(start, -1) : null,
          cancel_reason: status === 'cancelled' ? 'Bentrok dengan kegiatan dinas.' : null,
          created_by: admin.id,
        },
      })
      if (status === 'draft') continue

      const members = [[kepsek, 'pimpinan'], [waka, 'moderator'], [notulis, 'notulis'], ...guru.map((g) => [g, 'peserta'])]
      for (const [n, [user, role]] of members.entries()) {
        const past = start < now()
        const participant = await db.meetingParticipant.create({
          data: {
            meeting_id: meeting.id,
            user_id: user.id,
            is_required: n < 5,
            meeting_role: role,
            confirmation_status: n === 4 ? 'not_attending' : 'attending',
            confirmed_at: addDays(start, -2),
          },
        })
        const checkedIn = status === 'completed' || (day === 0 && n < 3 && start < now())
        if (!checkedIn) {
          await db.meetingAttendance.create({ data: { meeting_id: meeting.id, meeting_participant_id: participant.id, user_id: user.id, status: 'not_checked_in' } })
        } else {
          const att = n === 4 ? 'excused' : n === 5 ? 'late' : 'present'
          const attended = AttendanceStatus.countsAsAttended(att)
          await db.meetingAttendance.create({
            data: {
              meeting_id: meeting.id,
              meeting_participant_id: participant.id,
              user_id: user.id,
              status: att,
              checked_in_at: attended ? addMinutes(start, n === 5 ? 25 : 2) : null,
              method: attended ? 'qr' : 'admin',
            },
          })
        }
      }

      if (status === 'completed') {
        const minuteStatus = day >= -20 ? 'pending_approval' : 'published'
        const minute = await db.meetingMinute.create({
          data: {
            meeting_id: meeting.id,
            minute_taker_id: notulis.id,
            status: minuteStatus,
            discussion_summary: `Pembukaan oleh Kepala Sekolah.\n\nPembahasan ${title}: seluruh bidang menyampaikan laporan dan kendala.`,
            conclusion: 'Rapat menyepakati langkah tindak lanjut sesuai keputusan.',
            submitted_at: addDays(start, 1),
            published_at: minuteStatus === 'published' ? addDays(start, 3) : null,
          },
        })
        const decision = await db.meetingDecision.create({
          data: { meeting_id: meeting.id, meeting_minute_id: minute.id, sequence: 1, title: 'Setiap bidang menyerahkan laporan tindak lanjut', created_by: admin.id },
        })
        await db.followUpTask.create({
          data: {
            meeting_decision_id: decision.id,
            meeting_id: meeting.id,
            title: `Tindak lanjut: ${title}`,
            assignee_id: guru[i % guru.length].id,
            priority: i % 2 ? 'high' : 'medium',
            due_date: dateOnly(today.plus({ days: day + 14 }).toFormat('yyyy-MM-dd')),
            status: day < -60 ? 'done' : 'open',
            progress: day < -60 ? 100 : 40,
            created_by: admin.id,
          },
        })
      }
    }
  })
}

export const SEEDERS = {
  RolePermissionSeeder: seedRolesAndPermissions,
  MasterDataSeeder: seedMasterData,
  DemoUserSeeder: seedDemoUsers,
  DemoMeetingSeeder: seedDemoMeetings,
}

/** DatabaseSeeder: role & master data selalu; data demo hanya di luar produksi. */
export async function seedDatabase(prisma) {
  await seedRolesAndPermissions(prisma)
  await seedMasterData(prisma)
  if (config.app.env !== 'production') {
    await seedDemoUsers(prisma)
    await seedDemoMeetings(prisma)
  }
}
