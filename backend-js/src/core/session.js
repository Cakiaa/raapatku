import { config } from '../config'
import { randomString, safeEqual } from './crypto'
import { ApiError } from './http-errors'

/**
 * Sesi cookie HttpOnly yang disimpan di tabel `sessions` + token CSRF (pola Sanctum SPA):
 * - GET /sanctum/csrf-cookie memasang cookie XSRF-TOKEN (dapat dibaca JS) dan cookie sesi.
 * - Request yang mengubah data wajib mengirim header X-XSRF-TOKEN yang sama dengan token sesi.
 * Tidak ada token akses di localStorage.
 */

/** Masa berlaku sesi memakai jam sistem nyata (bukan jam aplikasi yang dapat dimajukan saat test). */
const unix = () => Math.floor(Date.now() / 1000)

const LOGIN_KEY = 'login_web'
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function cookieOptions(maxAgeMs, httpOnly) {
  const s = config.session
  return {
    httpOnly,
    secure: s.secure,
    sameSite: s.sameSite,
    path: s.path,
    domain: s.domain || undefined,
    maxAge: maxAgeMs,
  }
}

class SessionHandle {
  constructor(store, row) {
    this.store = store
    this.id = row?.id ?? randomString(40)
    this.data = row ? decode(row.payload) : {}
    this.isNew = !row
    this.dirty = !row
    this.lastActivity = row?.last_activity ?? 0
    this.oldIds = []
  }

  get(key, def = null) {
    return this.data[key] ?? def
  }

  put(key, value) {
    this.data[key] = value
    this.dirty = true
  }

  forget(key) {
    delete this.data[key]
    this.dirty = true
  }

  token() {
    if (!this.data._token) this.put('_token', randomString(40))
    return this.data._token
  }

  regenerateToken() {
    this.put('_token', randomString(40))
  }

  /** Ganti id sesi (cegah session fixation), data tetap. */
  regenerate() {
    this.oldIds.push(this.id)
    this.id = randomString(40)
    this.dirty = true
  }

  /** Kosongkan sesi + id baru (logout). */
  invalidate() {
    this.data = {}
    this.regenerate()
  }

  get userId() {
    return this.data[LOGIN_KEY] ?? null
  }

  login(userId, remember = false) {
    this.put(LOGIN_KEY, userId)
    if (remember) this.put('_remember', true)
  }

  logout() {
    this.forget(LOGIN_KEY)
    this.forget('_remember')
  }

  lifetimeMs() {
    return this.data._remember ? config.session.rememberDays * 86_400_000 : config.session.lifetimeMinutes * 60_000
  }
}

const decode = (payload) => {
  try {
    return JSON.parse(Buffer.from(payload, 'base64').toString('utf8'))
  } catch {
    return {}
  }
}
const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64')

/**
 * Middleware Express: memuat sesi dari cookie, memverifikasi CSRF, lalu menyimpan sesi
 * dan memasang cookie sebelum respons dikirim.
 */
export function sessionMiddleware(prisma, { csrfExcept = [] } = {}) {
  const db = () => prisma.client

  return async function session(req, res, next) {
    try {
      const cookieName = config.session.cookie
      const id = req.cookies?.[cookieName]
      let row = null
      if (id && /^[A-Za-z0-9]{40}$/.test(id)) {
        row = await db().session.findUnique({ where: { id } })
        if (row) {
          const handle = new SessionHandle(null, row)
          if (unix() - row.last_activity > handle.lifetimeMs() / 1000) {
            await db().session.deleteMany({ where: { id } })
            row = null
          }
        }
      }
      const sess = new SessionHandle(null, row)
      // StartSession: token CSRF selalu ada sejak awal, sehingga ikut tersimpan bersama sesi.
      sess.token()
      req.session = sess

      // Simpan sesi tepat sebelum header dikirim.
      const originalWriteHead = res.writeHead
      let persisted = false
      const persist = async () => {
        if (persisted) return
        persisted = true
        await saveSession(db(), sess, req)
      }
      req.persistSession = persist
      res.writeHead = function writeHead(...args) {
        const maxAge = sess.lifetimeMs()
        res.cookie(cookieName, sess.id, cookieOptions(maxAge, config.session.httpOnly))
        res.cookie('XSRF-TOKEN', sess.token(), cookieOptions(maxAge, false))
        return originalWriteHead.apply(this, args)
      }

      // CSRF (VerifyCsrfToken): metode yang mengubah data harus membawa token sesi.
      const excepted = csrfExcept.some((prefix) => req.path.startsWith(prefix))
      if (!SAFE_METHODS.has(req.method) && !excepted) {
        const header = req.get('X-XSRF-TOKEN') ?? req.get('X-CSRF-TOKEN') ?? req.body?._token
        const expected = sess.data._token
        if (!header || !expected || !safeEqual(header, expected)) {
          throw new ApiError(419, 'Token keamanan kedaluwarsa. Muat ulang halaman.', { code: 'csrf_mismatch' })
        }
      }

      // Tulis sesi ke DB sebelum respons dikirim (await di interceptor), atau saat respons selesai.
      res.on('finish', () => {
        persist().catch(() => {})
      })
      next()
    } catch (error) {
      next(error)
    }
  }
}

async function saveSession(db, sess, req) {
  const ts = unix()
  for (const oldId of sess.oldIds) await db.session.deleteMany({ where: { id: oldId } })
  const fresh = ts - sess.lastActivity > 60
  if (!sess.dirty && !fresh) return
  const data = {
    user_id: sess.userId,
    ip_address: req.ip ?? null,
    user_agent: String(req.get('User-Agent') ?? '').slice(0, 1000) || null,
    payload: encode(sess.data),
    last_activity: ts,
  }
  await db.session.upsert({ where: { id: sess.id }, create: { id: sess.id, ...data }, update: data })
  // Lotre GC seperti Laravel (2/100): hapus sesi kedaluwarsa.
  if (Math.random() < 0.02) {
    await db.session.deleteMany({ where: { last_activity: { lt: ts - config.session.lifetimeMinutes * 60 } } })
  }
}

/** Middleware TrimStrings + ConvertEmptyStringsToNull (Laravel global middleware). */
export function normalizeInput(req, _res, next) {
  const except = new Set(['current_password', 'password', 'password_confirmation'])
  const clean = (value, key) => {
    if (typeof value === 'string') {
      const v = except.has(key) ? value : value.trim()
      return v === '' ? null : v
    }
    if (Array.isArray(value)) return value.map((x) => clean(x))
    if (value && typeof value === 'object' && !Buffer.isBuffer(value)) {
      const out = {}
      for (const [k, v] of Object.entries(value)) out[k] = clean(v, k)
      return out
    }
    return value
  }
  if (req.body && typeof req.body === 'object') req.body = clean(req.body)
  if (req.query && typeof req.query === 'object') {
    const q = clean({ ...req.query })
    Object.defineProperty(req, 'query', { value: q, writable: true, configurable: true })
  }
  next()
}
