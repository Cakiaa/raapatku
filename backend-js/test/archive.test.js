import fs from 'node:fs'
import path from 'node:path'
import { reloadConfig } from '../src/config'
import { MeetingService } from '../src/services/meeting.service'
import { ArchiveService } from '../src/services/archive.service'
import { ScheduledTasks } from '../src/services/scheduled-tasks.service'
import { createMeeting, createUser, useApp } from './helpers'

const ctx = useApp()

// Database arsip tiruan di server MySQL yang sama dengan database test.
const base = new URL(process.env.DATABASE_URL)
const ARCHIVE_DB = `${base.pathname.slice(1)}_arsip`
const archiveUrl = () => Object.assign(new URL(base), { pathname: `/${ARCHIVE_DB}` }).toString()
const DOWN_URL = 'mysql://root@127.0.0.1:1/arsip_mati'

function useArchive(url) {
  if (url) process.env.ARCHIVE_DATABASE_URL = url
  else delete process.env.ARCHIVE_DATABASE_URL
  process.env.ARCHIVE_CONNECT_TIMEOUT = '1000'
  reloadConfig()
}

const archiveRows = () => ctx.db.$queryRawUnsafe(`SELECT * FROM \`${ARCHIVE_DB}\`.notulen_rapat ORDER BY id`)

describe('Salinan notulensi ke database arsip sekolah', () => {
  let meeting
  let admin
  let guru
  let minute

  beforeAll(async () => {
    const ddl = fs.readFileSync(path.join(__dirname, '../deploy/arsip-notulen.sql'), 'utf8').replace(/^--.*$/gm, '')
    await ctx.db.$executeRawUnsafe(`CREATE DATABASE IF NOT EXISTS \`${ARCHIVE_DB}\``)
    await ctx.db.$executeRawUnsafe(ddl.replace('`notulen_rapat`', `\`${ARCHIVE_DB}\`.\`notulen_rapat\``))
  })

  afterAll(async () => {
    await ctx.db.$executeRawUnsafe(`DROP DATABASE IF EXISTS \`${ARCHIVE_DB}\``)
    delete process.env.ARCHIVE_DATABASE_URL
    delete process.env.ARCHIVE_CONNECT_TIMEOUT
    reloadConfig()
  })

  beforeEach(async () => {
    await ctx.db.$executeRawUnsafe(`DELETE FROM \`${ARCHIVE_DB}\`.notulen_rapat`)
    admin = await createUser({ roles: ['admin'] }, ctx)
    const leader = await createUser({ roles: ['pimpinan'] }, ctx)
    guru = await createUser({ roles: ['peserta'] }, ctx)
    meeting = await createMeeting({ leader_id: leader.id, created_by: admin.id }, ctx)
    await ctx.prisma.transaction(() => ctx.app.get(MeetingService).syncParticipants(meeting, [guru.id], []))
    minute = await ctx.db.meetingMinute.create({
      data: {
        meeting_id: meeting.id,
        status: 'approved',
        discussion_summary: 'Pembahasan jadwal PTS.',
        conclusion: 'PTS dilaksanakan minggu depan.',
        action_items: [{ title: 'Kumpulkan soal', assignee_id: guru.id, due_date: '2026-11-05', priority: 'high' }],
        approved_by: leader.id,
      },
    })
    await ctx.db.meetingDecision.create({ data: { meeting_id: meeting.id, meeting_minute_id: minute.id, sequence: 1, title: 'PTS dimulai 3 November', created_by: admin.id } })
  })

  async function publish() {
    await ctx.agent.actingAs(admin)
    const res = await ctx.agent.post(`/api/v1/minutes/${minute.id}/publish`)
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('published')
    await ctx.app.get(ArchiveService).settle()
    return ctx.db.meetingMinute.findUnique({ where: { id: minute.id } })
  }

  test('copies the published minute to the archive table', async () => {
    useArchive(archiveUrl())
    const saved = await publish()
    expect(saved.archived_at).not.toBeNull()
    expect(saved.archive_error).toBeNull()

    const [row] = await archiveRows()
    expect(Number(row.sumber_id)).toBe(minute.id)
    expect(row.kode_rapat).toBe(meeting.code)
    expect(row.judul_rapat).toBe(meeting.title)
    expect(row.kesimpulan).toBe('PTS dilaksanakan minggu depan.')
    const json = (v) => (typeof v === 'string' ? JSON.parse(v) : v)
    expect(json(row.keputusan)).toEqual([{ urutan: 1, judul: 'PTS dimulai 3 November', uraian: null }])
    expect(json(row.tindak_lanjut)[0]).toMatchObject({ judul: 'Kumpulkan soal', penanggung_jawab: guru.name, tenggat: '2026-11-05', prioritas: 'high' })
    expect(Number(row.jumlah_peserta)).toBe(2) // pimpinan + guru
    expect(row.diterbitkan_oleh).toBe(admin.name)
  })

  test('publishing succeeds when the archive is down and is retried by the scheduler', async () => {
    useArchive(DOWN_URL)
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    let saved = await publish()
    expect(saved.archived_at).toBeNull()
    expect(saved.archive_attempts).toBe(1)
    expect(saved.archive_error).toMatch(/ECONNREFUSED/)
    expect(log).toHaveBeenCalled()
    log.mockRestore()
    expect(await ctx.db.followUpTask.count()).toBe(1) // tindak lanjut tetap dibuat

    useArchive(archiveUrl())
    expect(await ctx.app.get(ScheduledTasks).archiveMinutes()).toBe('Diarsipkan: 1, gagal: 0')
    saved = await ctx.db.meetingMinute.findUnique({ where: { id: minute.id } })
    expect(saved.archived_at).not.toBeNull()
    expect(saved.archive_error).toBeNull()
    expect(await archiveRows()).toHaveLength(1)

    // Sudah terarsip → tidak dikirim lagi; kirim ulang paksa tetap satu baris (upsert).
    expect(await ctx.app.get(ScheduledTasks).archiveMinutes()).toBe('Tidak ada notulensi yang menunggu.')
    await ctx.app.get(ArchiveService).push([minute.id])
    expect(await archiveRows()).toHaveLength(1)
  })

  test('does nothing when ARCHIVE_DATABASE_URL is empty', async () => {
    useArchive(null)
    const saved = await publish()
    expect(saved.archived_at).toBeNull()
    expect(saved.archive_attempts).toBe(0)
    expect(await ctx.app.get(ScheduledTasks).archiveMinutes()).toBe('Arsip nonaktif (ARCHIVE_DATABASE_URL kosong).')
  })
})
