import http from 'node:http'
import { reloadConfig } from '../src/config'
import { MeetingService } from '../src/services/meeting.service'
import { MinuteApiService } from '../src/services/minute-api.service'
import { ScheduledTasks } from '../src/services/scheduled-tasks.service'
import { createMeeting, createUser, useApp } from './helpers'

const ctx = useApp()

// API arsip tiruan: mencatat setiap kiriman; `reply` menentukan status respons.
const received = []
let reply = 201
const server = http.createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const form = await new Request('http://arsip.test', { method: 'POST', headers: req.headers, body: Buffer.concat(chunks) }).formData()
  received.push({ headers: req.headers, metadata: JSON.parse(form.get('metadata')), file: form.get('file') })
  res.writeHead(reply, { 'Content-Type': 'application/json' }).end(reply < 300 ? '{"ok":true}' : '{"message":"Token salah"}')
})
let apiUrl

function useApi(url, extra = {}) {
  for (const k of ['ARCHIVE_API_URL', 'ARCHIVE_API_TOKEN', 'ARCHIVE_API_FORMAT']) delete process.env[k]
  if (url) Object.assign(process.env, { ARCHIVE_API_URL: url, ARCHIVE_API_TOKEN: 'rahasia', ...extra })
  process.env.ARCHIVE_API_TIMEOUT = '2000'
  reloadConfig()
}

describe('Kirim berkas notulensi ke API arsip', () => {
  let meeting
  let admin
  let guru
  let minute

  beforeAll(async () => {
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    apiUrl = `http://127.0.0.1:${server.address().port}/api/notulen`
  })

  afterAll(async () => {
    await new Promise((r) => server.close(r))
    useApi(null)
    delete process.env.ARCHIVE_API_TIMEOUT
    reloadConfig()
  })

  beforeEach(async () => {
    received.length = 0
    reply = 201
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
    await ctx.app.get(MinuteApiService).settle()
    return ctx.db.meetingMinute.findUnique({ where: { id: minute.id } })
  }

  test('posts the PDF and metadata when a minute is published', async () => {
    useApi(apiUrl)
    const saved = await publish()
    expect(saved.api_sent_at).not.toBeNull()
    expect(saved.api_send_error).toBeNull()
    expect(saved.api_send_attempts).toBe(1)

    expect(received).toHaveLength(1)
    const [{ headers, metadata, file }] = received
    expect(headers.authorization).toBe('Bearer rahasia')
    expect(headers['idempotency-key']).toBe(`rapatku-notulensi-${minute.id}-v${saved.version}`)
    expect(file.type).toBe('application/pdf')
    expect(file.name).toMatch(/^notulensi-.+\.pdf$/)
    expect(Buffer.from(await file.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-')
    expect(metadata).toMatchObject({ sumber: 'rapatku', sumber_id: minute.id, kode_rapat: meeting.code, kesimpulan: 'PTS dilaksanakan minggu depan.', diterbitkan_oleh: admin.name })
    expect(metadata.keputusan).toEqual([{ urutan: 1, judul: 'PTS dimulai 3 November', uraian: null }])
    expect(metadata.tindak_lanjut[0]).toMatchObject({ judul: 'Kumpulkan soal', penanggung_jawab: guru.name, tenggat: '2026-11-05' })
    expect(metadata.jumlah_peserta).toBe(2)
  })

  test('can send a Word file instead', async () => {
    useApi(apiUrl, { ARCHIVE_API_FORMAT: 'docx' })
    await publish()
    expect(received[0].file.type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    expect(received[0].file.name).toMatch(/\.docx$/)
  })

  test('publishing succeeds when the API rejects, and the scheduler retries', async () => {
    useApi(apiUrl)
    reply = 401
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    let saved = await publish()
    expect(saved.api_sent_at).toBeNull()
    expect(saved.api_send_attempts).toBe(1)
    expect(saved.api_send_error).toMatch(/HTTP 401: .*Token salah/)
    expect(log).toHaveBeenCalled()
    log.mockRestore()
    expect(await ctx.db.followUpTask.count()).toBe(1) // tindak lanjut tetap dibuat

    reply = 200
    expect(await ctx.app.get(ScheduledTasks).sendMinutesToApi()).toBe('Terkirim: 1, gagal: 0')
    saved = await ctx.db.meetingMinute.findUnique({ where: { id: minute.id } })
    expect(saved.api_sent_at).not.toBeNull()
    expect(saved.api_send_error).toBeNull()
    expect(received).toHaveLength(2)
    expect(await ctx.app.get(ScheduledTasks).sendMinutesToApi()).toBe('Tidak ada notulensi yang menunggu.')
  })

  test('records connection errors', async () => {
    const closed = http.createServer()
    await new Promise((r) => closed.listen(0, '127.0.0.1', r))
    const { port } = closed.address()
    await new Promise((r) => closed.close(r))
    useApi(`http://127.0.0.1:${port}/api/notulen`)
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    const saved = await publish()
    log.mockRestore()
    expect(saved.api_sent_at).toBeNull()
    expect(saved.api_send_error).toMatch(/ECONNREFUSED/)
  })

  test('does nothing when ARCHIVE_API_URL is empty', async () => {
    useApi(null)
    const saved = await publish()
    expect(saved.api_send_attempts).toBe(0)
    expect(received).toHaveLength(0)
    expect(await ctx.app.get(ScheduledTasks).sendMinutesToApi()).toBe('Kirim API nonaktif (ARCHIVE_API_URL kosong).')
  })
})
