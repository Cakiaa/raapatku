import { Link } from 'react-router-dom'
import { MapPin, Video } from 'lucide-react'
import { EmptyState } from '@/components/ui/states'
import { DateTile } from '@/components/meetings/DateTile'
import { MeetingStatusBadge } from '@/components/meetings/MeetingStatusBadge'
import { formatTimeRange } from '@/lib/format'

export function UpcomingMeetings({ meetings, canCreate }) {
  if (!meetings.length) {
    return (
      <EmptyState
        title="Belum ada rapat terjadwal"
        message={canCreate ? 'Rapat yang Anda jadwalkan akan muncul di sini.' : 'Rapat yang melibatkan Anda akan muncul di sini.'}
      />
    )
  }

  return (
    <ul className="divide-y divide-line">
      {meetings.map((m) => (
        <li key={m.id} className="py-1 first:pt-0 last:pb-0">
          <Link to={`/meetings/${m.id}`} className="-mx-2 flex gap-3 rounded-lg px-2 py-2 hover:bg-paper">
          <DateTile value={m.start_at} timeZone={m.timezone} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-text" title={m.title}>{m.title}</p>
            <p className="tabular mt-0.5 text-[13px] text-muted">{formatTimeRange(m.start_at, m.end_at, m.timezone)}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="inline-flex items-center gap-1">
                {m.type === 'online' ? <Video className="size-3.5" aria-hidden /> : <MapPin className="size-3.5" aria-hidden />}
                {m.type === 'online' ? 'Online' : m.location || 'Lokasi belum diisi'}
              </span>
              <MeetingStatusBadge status={m.status} />
            </div>
          </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}
