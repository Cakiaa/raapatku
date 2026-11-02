import { StatusBadge } from './StatusBadge'

export function MeetingStatusBadge({ status }) {
  return <StatusBadge kind="meeting" value={status} />
}
