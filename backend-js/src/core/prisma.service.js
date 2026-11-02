import { AsyncLocalStorage } from 'node:async_hooks'
import { Injectable } from '@nestjs/common'
import { Prisma, PrismaClient } from '@prisma/client'
import { PrismaMariaDb } from '@prisma/adapter-mariadb'
import { config } from '../config'
import { now } from './dates'

/** Kolom BIGINT dikembalikan Prisma sebagai BigInt; aplikasi memakai Number (id < 2^53). */
export function toNumbers(value) {
  if (typeof value === 'bigint') return Number(value)
  if (Array.isArray(value)) return value.map(toNumbers)
  if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value)) {
    if (Prisma.Decimal && value instanceof Prisma.Decimal) return value
    const out = {}
    for (const [k, v] of Object.entries(value)) out[k] = toNumbers(v)
    return out
  }
  return value
}

/** Nilai null untuk kolom JSON nullable (Prisma membedakan DbNull dan JsonNull). */
export const json = (value) => (value === null || value === undefined ? Prisma.DbNull : value)

/** Kode error duplikat (UNIQUE) dari Prisma / driver. */
export function isUniqueViolation(error, needle) {
  const code = error?.code
  const text = `${error?.message ?? ''} ${JSON.stringify(error?.meta ?? {})}`
  const dup = code === 'P2002' || /Duplicate entry|ER_DUP_ENTRY|UniqueConstraintViolation/i.test(text)
  return dup && (!needle || text.includes(needle))
}

function adapterFromUrl(url) {
  const u = new URL(url)
  return new PrismaMariaDb({
    host: u.hostname,
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ''),
    connectionLimit: config.database.connectionLimit,
    // Nilai tanggal ditulis/dibaca sebagai string UTC (sama dengan Laravel: app.timezone = UTC).
    timezone: '+00:00',
    initSql: [
      // Detik pecahan dipotong (bukan dibulatkan), seperti format 'Y-m-d H:i:s' Laravel.
      "SET SESSION sql_mode = CONCAT(@@sql_mode, ',TIME_TRUNCATE_FRACTIONAL')",
      // Zona sesi MySQL dibiarkan default server, persis seperti koneksi Laravel. Kolom TIMESTAMP
      // dikonversi MySQL memakai zona sesi; menyamakannya membuat nilai identik bagi kedua backend.
      'SET time_zone = @@global.time_zone',
      // Opsional (dipakai test): gagal cepat dengan pesan jelas bila menunggu lock terlalu lama.
      ...(process.env.DB_LOCK_WAIT_TIMEOUT ? [`SET SESSION innodb_lock_wait_timeout = ${Number(process.env.DB_LOCK_WAIT_TIMEOUT)}`] : []),
    ],
  })
}

/** Model dengan timestamps() Laravel: created_at & updated_at diisi otomatis memakai jam aplikasi. */
const TIMESTAMPED = new Set([
  'Department', 'Position', 'User', 'Role', 'Permission', 'RoleUser', 'Meeting', 'MeetingParticipant',
  'MeetingInvitation', 'QrCheckinToken', 'MeetingAttendance', 'MeetingMinute', 'MeetingDecision', 'FollowUpTask',
  'MeetingAttachment', 'WhatsappMessageLog', 'WebhookEvent', 'Notification', 'PersonalAccessToken',
])
const CREATED_ONLY = new Set(['AuditLog', 'MeetingMinuteRevision'])

function stamp(model, operation, args) {
  const ts = now()
  const onCreate = (data) => {
    if (!data) return data
    if (TIMESTAMPED.has(model)) return { created_at: ts, updated_at: ts, ...data }
    if (CREATED_ONLY.has(model)) return { created_at: ts, ...data }
    return data
  }
  const onUpdate = (data) => (data && TIMESTAMPED.has(model) && !('updated_at' in data) ? { ...data, updated_at: ts } : data)

  if (operation === 'create') return { ...args, data: onCreate(args.data) }
  if (operation === 'createMany' || operation === 'createManyAndReturn') {
    const rows = Array.isArray(args.data) ? args.data.map(onCreate) : onCreate(args.data)
    return { ...args, data: rows }
  }
  if (operation === 'update' || operation === 'updateMany' || operation === 'updateManyAndReturn') return { ...args, data: onUpdate(args.data) }
  if (operation === 'upsert') return { ...args, create: onCreate(args.create), update: onUpdate(args.update) }
  return args
}

function createClient() {
  const base = new PrismaClient({ adapter: adapterFromUrl(config.database.url) })
  return base.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          return toNumbers(await query(stamp(model, operation, args)))
        },
      },
      async $allOperations({ args, query }) {
        return toNumbers(await query(args))
      },
    },
  })
}

const store = new AsyncLocalStorage()

/**
 * Akses database. `this.prisma.db` otomatis memakai klien transaksi aktif (bila ada), sehingga
 * service dapat saling memanggil di dalam satu transaksi tanpa meneruskan objek tx — seperti DB::transaction.
 */
@Injectable()
export class PrismaService {
  constructor() {
    this.client = createClient()
  }

  get db() {
    return store.getStore()?.tx ?? this.client
  }

  get inTransaction() {
    return Boolean(store.getStore())
  }

  /** Transaksi bersarang: panggilan di dalam transaksi aktif memakai transaksi yang sama. */
  async transaction(fn) {
    const current = store.getStore()
    if (current) return fn(current.tx)
    const ctx = { tx: null, afterCommit: [] }
    const result = await this.client.$transaction(
      (tx) => {
        ctx.tx = tx
        return store.run(ctx, () => fn(tx))
      },
      { maxWait: 10_000, timeout: 30_000 },
    )
    for (const cb of ctx.afterCommit) await cb()
    return result
  }

  /** Jalankan setelah transaksi aktif di-commit (langsung bila tidak dalam transaksi). */
  async afterCommit(cb) {
    const current = store.getStore()
    if (current) current.afterCommit.push(cb)
    else await cb()
  }

  async onModuleDestroy() {
    await this.client.$disconnect()
  }
}
