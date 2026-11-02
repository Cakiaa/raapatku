const DEFAULT_TZ = 'Asia/Jakarta'

const tzLabel = { 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT' }

function toDate(value) {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

export function formatDate(value, { timeZone = DEFAULT_TZ, weekday = true } = {}) {
  const d = toDate(value)
  if (!d) return '—'
  return new Intl.DateTimeFormat('id-ID', {
    timeZone,
    weekday: weekday ? 'long' : undefined,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d)
}

export function formatTime(value, { timeZone = DEFAULT_TZ } = {}) {
  const d = toDate(value)
  if (!d) return '—'
  return new Intl.DateTimeFormat('id-ID', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false })
    .format(d)
    .replace('.', ':')
}

export function formatTimeRange(start, end, timeZone = DEFAULT_TZ) {
  return `${formatTime(start, { timeZone })}–${formatTime(end, { timeZone })} ${tzLabel[timeZone] ?? timeZone}`
}

/** Bagian tanggal untuk "ubin tanggal": { day: '22', month: 'Okt', weekday: 'Kam' } */
export function dateParts(value, timeZone = DEFAULT_TZ) {
  const d = toDate(value)
  if (!d) return { day: '—', month: '', weekday: '' }
  const part = (opts) => new Intl.DateTimeFormat('id-ID', { timeZone, ...opts }).format(d)
  return {
    day: part({ day: 'numeric' }),
    month: part({ month: 'short' }).replace('.', ''),
    weekday: part({ weekday: 'short' }).replace('.', ''),
  }
}

export function isSameDayInTz(a, b, timeZone = DEFAULT_TZ) {
  const fmt = (v) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(toDate(v))
  return toDate(a) && toDate(b) ? fmt(a) === fmt(b) : false
}

export function formatMonth(yyyyMm) {
  const [y, m] = yyyyMm.split('-').map(Number)
  return new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(new Date(Date.UTC(y, m - 1, 15))).replace('.', '')
}

export function formatRelative(value) {
  const d = toDate(value)
  if (!d) return ''
  const diff = (d.getTime() - Date.now()) / 1000
  const rtf = new Intl.RelativeTimeFormat('id-ID', { numeric: 'auto' })
  const units = [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]
  for (const [unit, secs] of units) {
    if (Math.abs(diff) >= secs) return rtf.format(Math.round(diff / secs), unit)
  }
  return 'baru saja'
}

export function formatNumber(n) {
  return new Intl.NumberFormat('id-ID').format(n ?? 0)
}

export function initials(name = '') {
  return name
    .split(',')[0] // buang gelar belakang (", S.Pd.")
    .split(/\s+/)
    .filter((w) => w && !w.endsWith('.')) // buang gelar depan ("Dra.", "Dr.", "H.")
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')
}
