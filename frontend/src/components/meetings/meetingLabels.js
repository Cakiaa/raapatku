// Pemetaan nada warna per status. Label teks tetap dari /references (backend).
export const MEETING_STATUS_TONE = { draft: 'neutral', scheduled: 'info', ongoing: 'seal', completed: 'ok', cancelled: 'danger' }
export const CONFIRMATION_TONE = { pending: 'neutral', attending: 'ok', not_attending: 'danger', tentative: 'warn' }
export const ATTENDANCE_TONE = { not_checked_in: 'neutral', present: 'ok', late: 'seal', excused: 'info', sick: 'info', absent: 'danger' }
export const MINUTE_TONE = { draft: 'neutral', pending_approval: 'seal', approved: 'info', revision_required: 'warn', published: 'ok' }
export const TASK_TONE = { open: 'neutral', in_progress: 'info', done: 'ok', cancelled: 'danger' }
export const PRIORITY_TONE = { low: 'neutral', medium: 'info', high: 'warn', urgent: 'danger' }
