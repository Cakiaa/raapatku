import { Badge } from '@/components/ui/badge'
import { labelFrom, useReferences } from '@/hooks/useReferences'
import {
  ATTENDANCE_TONE, CONFIRMATION_TONE, MEETING_STATUS_TONE, MINUTE_TONE, PRIORITY_TONE, TASK_TONE,
} from './meetingLabels'

const MAP = {
  meeting: ['meeting_statuses', MEETING_STATUS_TONE],
  confirmation: ['confirmation_statuses', CONFIRMATION_TONE],
  attendance: ['attendance_statuses', ATTENDANCE_TONE],
  minute: ['minute_statuses', MINUTE_TONE],
  task: ['task_statuses', TASK_TONE],
  priority: ['task_priorities', PRIORITY_TONE],
}

/** Badge status generik; label diambil dari backend agar konsisten di seluruh aplikasi. */
export function StatusBadge({ kind, value, className }) {
  const { data } = useReferences()
  if (!value) return null
  const [key, tones] = MAP[kind]
  return (
    <Badge tone={tones[value] ?? 'neutral'} className={className}>
      {labelFrom(data?.[key], value)}
    </Badge>
  )
}
