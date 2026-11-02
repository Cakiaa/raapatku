import request from 'supertest'
import { createApp } from '../src/bootstrap'
import { reloadConfig } from '../src/config'
import { PrismaService } from '../src/core/prisma.service'
import { RateLimiter } from '../src/core/rate-limiter'
import { addMinutes, clock, now } from '../src/core/dates'
import { randomString } from '../src/core/crypto'
import { seedRolesAndPermissions } from '../src/database/seeders'
import { hashPassword } from '../src/services/user.service'
import { Morph } from '../src/enums'

/**
 * Harness test (padanan Tests\TestCase): satu aplikasi per berkas test, database dikosongkan
 * & role/permission di-seed ulang sebelum setiap test (RefreshDatabase + $seed).
 */
export function useApp() {
  const ctx = {}
  beforeAll(async () => {
    reloadConfig()
    ctx.app = await createApp({ logger: false })
    await ctx.app.init()
    ctx.prisma = ctx.app.get(PrismaService)
    ctx.db = ctx.prisma.client
    ctx.server = ctx.app.getHttpServer()
  })
  beforeEach(async () => {
    reloadConfig()
    clock.set(null)
    RateLimiter.reset()
    await truncateAll(ctx.db)
    await seedRolesAndPermissions(ctx.prisma)
    ctx.agent = new Agent(ctx)
    factorySeq = 0
  })
  afterEach(() => clock.set(null))
  afterAll(async () => {
    await ctx.app?.close()
  })
  return ctx
}

async function truncateAll(db) {
  const tables = await db.$queryRawUnsafe(
    "SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> '_prisma_migrations'",
  )
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0')
    for (const { t } of tables) await tx.$executeRawUnsafe(`DELETE FROM \`${t}\``)
    await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1')
  })
}

/** Klien HTTP dengan cookie sesi + header X-XSRF-TOKEN (seperti axios di frontend). */
export class Agent {
  constructor(ctx) {
    this.ctx = ctx
    this.cookies = {}
  }

  /** Login langsung lewat sesi (padanan actingAs). */
  async actingAs(user) {
    const id = randomString(40)
    const token = randomString(40)
    await this.ctx.db.session.create({
      data: {
        id,
        user_id: user.id,
        payload: Buffer.from(JSON.stringify({ login_web: user.id, _token: token })).toString('base64'),
        last_activity: Math.floor(Date.now() / 1000),
      },
    })
    this.cookies = { 'rapatku-session': id, 'XSRF-TOKEN': token }
    return user
  }

  /** Buat pengguna dengan role lalu login sebagai dia (padanan actingAsRole). */
  async actingAsRole(...roles) {
    return this.actingAs(await createUser({ roles }, this.ctx))
  }

  logout() {
    this.cookies = {}
  }

  store(res) {
    for (const c of res.headers['set-cookie'] ?? []) {
      const [pair] = c.split(';')
      const i = pair.indexOf('=')
      this.cookies[pair.slice(0, i)] = decodeURIComponent(pair.slice(i + 1))
    }
  }

  async ensureCsrf() {
    if (!this.cookies['XSRF-TOKEN']) this.store(await this.send('get', '/sanctum/csrf-cookie'))
  }

  send(method, url, body, { files, headers = {}, binary = false } = {}) {
    let req = request(this.ctx.server)[method](url)
      .set('Accept', 'application/json')
      .set('Origin', 'http://localhost:5173')
    const cookie = Object.entries(this.cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
    if (cookie) req = req.set('Cookie', cookie)
    if (this.cookies['XSRF-TOKEN']) req = req.set('X-XSRF-TOKEN', this.cookies['XSRF-TOKEN'])
    for (const [k, v] of Object.entries(headers)) req = req.set(k, v)
    if (binary) {
      req = req.buffer(true).parse((res, cb) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => cb(null, Buffer.concat(chunks)))
      })
    }
    if (files) {
      for (const [field, file] of Object.entries(files)) req = req.attach(field, file.buffer, file.name)
      for (const [k, v] of Object.entries(body ?? {})) req = req.field(k, v)
    } else if (body !== undefined) {
      req = req.send(body)
    }
    return req
  }

  async call(method, url, body, opts) {
    if (method !== 'get') await this.ensureCsrf()
    const res = await this.send(method, url, body, opts)
    this.store(res)
    return res
  }

  get(url, opts) {
    return this.call('get', url, undefined, opts)
  }
  post(url, body = {}, opts) {
    return this.call('post', url, body, opts)
  }
  put(url, body = {}, opts) {
    return this.call('put', url, body, opts)
  }
  patch(url, body = {}, opts) {
    return this.call('patch', url, body, opts)
  }
  delete(url, body, opts) {
    return this.call('delete', url, body, opts)
  }
}

// ---------- Factory (padanan database/factories) ----------

let factorySeq = 0
let passwordHash = null
const seq = () => ++factorySeq

export async function createUser({ roles = [], ...attrs } = {}, ctx) {
  const db = ctx.db
  passwordHash ??= await hashPassword('password')
  const n = seq()
  const user = await db.user.create({
    data: {
      name: `Pengguna Uji ${n}`,
      email: `user${n}.${randomString(6).toLowerCase()}@example.test`,
      phone: `628${String(1000000000 + n * 7919).slice(0, 10)}`,
      password: passwordHash,
      is_active: true,
      email_verified_at: now(),
      remember_token: randomString(10),
      ...attrs,
    },
  })
  for (const name of roles) {
    const role = await db.role.upsert({
      where: { name },
      create: { name, display_name: name[0].toUpperCase() + name.slice(1) },
      update: {},
    })
    await db.roleUser.create({ data: { role_id: role.id, user_id: user.id } })
  }
  return user
}

/** Rapat terjadwal 3 hari lagi pukul 09:00 WIB (02:00 UTC), durasi 2 jam. */
export async function createMeeting(attrs = {}, ctx) {
  const db = ctx.db
  const start = attrs.start_at ?? defaultStart()
  const leaderId = attrs.leader_id ?? (await createUser({}, ctx)).id
  const createdBy = attrs.created_by ?? (await createUser({}, ctx)).id
  const n = seq()
  return db.meeting.create({
    data: {
      code: `RPT-${String(100000 + n)}-${String(n).padStart(4, '0')}`,
      title: `Rapat Uji ${n}`,
      category: 'koordinasi',
      agenda: 'Pembukaan. Pembahasan. Penutup.',
      description: 'Deskripsi rapat uji.',
      end_at: addMinutes(start, attrs.duration ?? 120),
      timezone: 'Asia/Jakarta',
      type: 'offline',
      location: 'Gedung Utama',
      room: 'Ruang Rapat 1',
      late_tolerance_minutes: 15,
      status: 'scheduled',
      ...omit(attrs, ['duration']),
      start_at: start,
      leader_id: leaderId,
      created_by: createdBy,
    },
  })
}

export const onlineMeeting = {
  type: 'online',
  online_platform: 'Google Meet',
  online_link: 'https://meet.google.com/abc-defg-hij',
  location: null,
  room: null,
}

export function defaultStart() {
  const d = new Date(now().getTime() + 3 * 86_400_000)
  d.setUTCHours(2, 0, 0, 0)
  return d
}

export async function createParticipant(meeting, user, attrs = {}, ctx) {
  return ctx.db.meetingParticipant.create({
    data: { meeting_id: meeting.id, user_id: user.id, is_required: true, meeting_role: 'peserta', confirmation_status: 'pending', ...attrs },
  })
}

export const notificationsOf = (userId, ctx) =>
  ctx.db.notification.findMany({ where: { notifiable_type: Morph.User, notifiable_id: userId }, orderBy: { created_at: 'asc' } })

/** Berkas uji dengan isi nyata (deteksi tipe berdasarkan isi). */
export const files = {
  pdf: (name = 'materi.pdf', kb = 120) => ({
    name,
    buffer: Buffer.concat([Buffer.from('%PDF-1.4\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n'), Buffer.alloc(kb * 1024, 0x20), Buffer.from('\n%%EOF\n')]),
  }),
  png: (name = 'bukti.png') => ({
    name,
    buffer: Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a1bf0000000049454e44ae426082', 'hex'),
  }),
  exe: (name = 'virus.exe') => ({ name, buffer: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(10 * 1024, 0x90)]) }),
}

const omit = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)))

export { clock, now }
