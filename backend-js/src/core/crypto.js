import crypto from 'node:crypto'
import { config } from '../config'

/**
 * Enkripsi kompatibel Laravel (Crypt::encryptString, AES-256-CBC + HMAC-SHA256) dengan APP_KEY.
 * Token undangan lama yang dienkripsi backend PHP tetap dapat dibaca, dan sebaliknya.
 */
function key() {
  const raw = config.app.key
  if (!raw) throw new Error('APP_KEY belum diatur. Jalankan: npm run key:generate')
  const buf = raw.startsWith('base64:') ? Buffer.from(raw.slice(7), 'base64') : Buffer.from(raw)
  if (buf.length !== 32) throw new Error('APP_KEY harus 32 byte (AES-256).')
  return buf
}

export function encryptString(value) {
  const k = key()
  const iv = crypto.randomBytes(16)
  const cipher = crypto.createCipheriv('aes-256-cbc', k, iv)
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]).toString('base64')
  const ivB64 = iv.toString('base64')
  const mac = crypto.createHmac('sha256', k).update(ivB64 + encrypted).digest('hex')
  return Buffer.from(JSON.stringify({ iv: ivB64, value: encrypted, mac, tag: '' })).toString('base64')
}

export function decryptString(payload) {
  const k = key()
  let data
  try {
    data = JSON.parse(Buffer.from(String(payload), 'base64').toString('utf8'))
  } catch {
    throw new Error('The payload is invalid.')
  }
  if (!data?.iv || !data?.value || !data?.mac) throw new Error('The payload is invalid.')
  const expected = crypto.createHmac('sha256', k).update(data.iv + data.value).digest('hex')
  if (!safeEqual(expected, data.mac)) throw new Error('The MAC is invalid.')
  const decipher = crypto.createDecipheriv('aes-256-cbc', k, Buffer.from(data.iv, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(data.value, 'base64')), decipher.final()]).toString('utf8')
}

export function generateAppKey() {
  return `base64:${crypto.randomBytes(32).toString('base64')}`
}

export const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex')
export const hmacSha256 = (value, secret) => crypto.createHmac('sha256', secret).update(value).digest('hex')

/** hash_equals: perbandingan waktu-konstan. */
export function safeEqual(a, b) {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

/** Token acak base64url (tanpa padding). 32 byte ≈ 43 karakter, 256 bit entropi. */
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url')

const ALNUM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

/** Str::random() */
export function randomString(length = 40) {
  let out = ''
  while (out.length < length) {
    for (const b of crypto.randomBytes(length)) {
      if (b < 248 && out.length < length) out += ALNUM[b % ALNUM.length]
    }
  }
  return out
}

/** Str::password(12, symbols: false): huruf & angka, masing-masing minimal satu. */
export function randomPassword(length = 12) {
  const letters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const digits = '0123456789'
  const pick = (set) => set[crypto.randomInt(set.length)]
  const chars = [pick(letters), pick(digits)]
  while (chars.length < length) chars.push(pick(letters + digits))
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

/** UUID v4 untuk id notifikasi. */
export const uuid = () => crypto.randomUUID()
