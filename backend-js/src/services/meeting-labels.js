import { config } from '../config'
import { fmt, longDate } from '../core/dates'

/** Singkatan zona (WIB/WITA/WIT). */
export const zoneLabel = (tz) => config.rapatku.meeting.timezones[tz] ?? tz

/** "Kamis, 22 Oktober 2026, 09:00–11:00 WIB" */
export function localLabel(meeting) {
  const tz = meeting.timezone
  return `${longDate(meeting.start_at, tz)}, ${timeRange(meeting)}`
}

/** "09:00–11:00 WIB" */
export function timeRange(meeting) {
  const tz = meeting.timezone
  return `${fmt(meeting.start_at, tz, 'HH:mm')}–${fmt(meeting.end_at, tz, 'HH:mm')} ${zoneLabel(tz)}`
}

const physical = (m) => [m.room, m.location].filter(Boolean).join(', ').trim()

/** Tempat rapat untuk dokumen (MeetingService::locationLabel). */
export function locationLabel(m) {
  if (m.type === 'online') return `${m.online_platform ? `${m.online_platform}: ` : ''}${m.online_link ?? ''}`.trim()
  if (m.type === 'offline') return physical(m)
  return `${physical(m)} / ${m.online_platform || 'Online'}: ${m.online_link ?? ''}`
}

export const categoryLabel = (category) => config.rapatku.meeting.categories[category] ?? category
