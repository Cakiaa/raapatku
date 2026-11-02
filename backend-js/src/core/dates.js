import { DateTime } from 'luxon'
import { config } from '../config'

/**
 * Jam aplikasi. Semua kode memakai now() (bukan new Date()) agar test dapat "menjelajah waktu"
 * seperti travelTo() di Laravel. Data disimpan UTC; zona instansi hanya untuk tampilan.
 */
let frozen = null

export const clock = {
  /** Bekukan waktu (test). null = kembali ke jam sistem. */
  set(date) {
    frozen = date ? new Date(date) : null
  },
  travel(ms) {
    frozen = new Date(now().getTime() + ms)
  },
}

export function now() {
  return frozen ? new Date(frozen) : new Date()
}

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

export const addMinutes = (d, n) => new Date(new Date(d).getTime() + n * MINUTE)
export const addHours = (d, n) => new Date(new Date(d).getTime() + n * HOUR)
export const addDays = (d, n) => new Date(new Date(d).getTime() + n * DAY)
export const unix = (d = now()) => Math.floor(new Date(d).getTime() / 1000)

const dt = (d) => DateTime.fromJSDate(d instanceof Date ? d : new Date(d), { zone: 'utc' })

/** DATE_ATOM / toIso8601String() dalam UTC, mis. 2026-10-23T03:00:00+00:00. */
export function iso(d) {
  if (!d) return null
  return dt(d).toFormat("yyyy-MM-dd'T'HH:mm:ssZZ")
}

/** Format waktu di zona tertentu memakai token luxon. */
export function fmt(d, tz, format, locale = 'id') {
  if (!d) return null
  return dt(d).setZone(tz).setLocale(locale).toFormat(format)
}

/** Waktu lokal "Y-m-d H:i" (zona tz) → Date UTC. null bila tidak valid. */
export function localToUtc(value, tz, format = 'yyyy-MM-dd HH:mm') {
  if (!value) return null
  const parsed = DateTime.fromFormat(String(value), format, { zone: tz })
  return parsed.isValid ? parsed.toUTC().toJSDate() : null
}

/** Awal/akhir hari (zona tz) dari tanggal "Y-m-d" atau Date, dikembalikan sebagai Date UTC. */
export function startOfDay(value, tz) {
  const base = value instanceof Date ? dt(value).setZone(tz) : DateTime.fromISO(String(value), { zone: tz })
  return base.startOf('day').toUTC().toJSDate()
}
export function endOfDay(value, tz) {
  const base = value instanceof Date ? dt(value).setZone(tz) : DateTime.fromISO(String(value), { zone: tz })
  return base.endOf('day').set({ millisecond: 0 }).toUTC().toJSDate()
}

/** Tanggal hari ini (Y-m-d) di zona instansi. */
export function todayString(tz = config.rapatku.timezone) {
  return dt(now()).setZone(tz).toFormat('yyyy-MM-dd')
}

/** Kolom DATE (due_date) → "Y-m-d". Prisma mengembalikan tengah malam UTC. */
export function dateString(d) {
  if (!d) return null
  return dt(d).toFormat('yyyy-MM-dd')
}

/** "Y-m-d" → Date untuk kolom DATE. */
export function dateOnly(value) {
  return new Date(`${value}T00:00:00.000Z`)
}

/** Label Indonesia, mis. "Kamis, 22 Oktober 2026". */
export const longDate = (d, tz) => fmt(d, tz, 'cccc, d MMMM yyyy')
/** "22 Oktober 2026" */
export const dayMonthYear = (d, tz) => fmt(d, tz, 'd MMMM yyyy')
/** "22 Oktober 2026 10:05" */
export const dayMonthYearTime = (d, tz) => fmt(d, tz, 'd MMMM yyyy HH:mm')

/** Label tanggal untuk kolom DATE "Y-m-d" (tanpa geser zona). */
export const dateLabel = (ymd) => (ymd ? DateTime.fromISO(String(ymd), { zone: 'utc' }).setLocale('id').toFormat('d MMMM yyyy') : null)

export const isValidDate = (value) => {
  if (value instanceof Date) return !Number.isNaN(value.getTime())
  if (typeof value !== 'string' || value.trim() === '') return false
  return DateTime.fromISO(value, { setZone: true }).isValid || !Number.isNaN(Date.parse(value))
}

/** Parse tanggal bebas (ISO / Date.parse), seperti Carbon::parse. */
export function parseDate(value, tz = 'utc') {
  if (value instanceof Date) return value
  const parsedIso = DateTime.fromISO(String(value), { zone: tz })
  if (parsedIso.isValid) return parsedIso.toUTC().toJSDate()
  const parsedSql = DateTime.fromSQL(String(value), { zone: tz })
  if (parsedSql.isValid) return parsedSql.toUTC().toJSDate()
  return new Date(value)
}
