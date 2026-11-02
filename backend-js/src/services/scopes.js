import { todayString, dateOnly } from '../core/dates'

/** Filter soft delete (SoftDeletes Laravel). */
export const alive = { deleted_at: null }

/** Rapat yang melibatkan user: sebagai peserta, pimpinan, moderator, atau notulis (scopeInvolving). */
export const involving = (userId) => ({
  OR: [
    { leader_id: userId },
    { moderator_id: userId },
    { minute_taker_id: userId },
    { participants: { some: { user_id: userId } } },
  ],
})

/** Terlambat = belum selesai/dibatalkan dan tenggat sudah lewat (tanggal hari ini, zona aplikasi). */
export const overdue = () => ({
  status: { notIn: ['done', 'cancelled'] },
  due_date: { lt: dateOnly(todayString()) },
})

/** Relasi lampiran bukti tugas (morphMany). */
export const taskAttachments = (taskId) => ({ attachable_type: 'App\\Models\\FollowUpTask', attachable_id: taskId, deleted_at: null })

/** Gabungkan beberapa where (AND), abaikan yang kosong. */
export const and = (...conditions) => {
  const list = conditions.filter((c) => c && Object.keys(c).length)
  if (!list.length) return {}
  return list.length === 1 ? list[0] : { AND: list }
}
