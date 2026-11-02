/**
 * Enum domain (padanan app/Enums/*.php). Nilai disimpan sebagai string di database.
 */

function defineEnum(labels, extra = {}) {
  const values = Object.keys(labels)
  return {
    values,
    label: (v) => labels[v] ?? v,
    options: () => values.map((value) => ({ value, label: labels[value] })),
    has: (v) => values.includes(v),
    ...extra,
  }
}

/**
 * State machine rapat:
 * draft → scheduled → ongoing → completed
 * draft|scheduled|ongoing → cancelled
 * scheduled → draft (ditarik kembali sebelum undangan dikirim)
 */
const meetingTransitions = {
  draft: ['scheduled', 'cancelled'],
  scheduled: ['draft', 'ongoing', 'completed', 'cancelled'],
  ongoing: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
}

export const MeetingStatus = defineEnum(
  { draft: 'Draft', scheduled: 'Terjadwal', ongoing: 'Berlangsung', completed: 'Selesai', cancelled: 'Dibatalkan' },
  {
    allowedTransitions: (from) => meetingTransitions[from] ?? [],
    canTransitionTo: (from, to) => (meetingTransitions[from] ?? []).includes(to),
    isFinal: (s) => s === 'completed' || s === 'cancelled',
  },
)

export const MeetingType = defineEnum(
  { online: 'Online', offline: 'Tatap muka', hybrid: 'Hybrid' },
  {
    requiresLink: (t) => t !== 'offline',
    requiresLocation: (t) => t !== 'online',
  },
)

export const MeetingRole = defineEnum({ peserta: 'Peserta', pimpinan: 'Pimpinan rapat', moderator: 'Moderator', notulis: 'Notulis' })

/** Konfirmasi kehadiran (RSVP). Bukan bukti hadir. */
export const ConfirmationStatus = defineEnum({
  pending: 'Belum konfirmasi',
  attending: 'Akan hadir',
  not_attending: 'Tidak dapat hadir',
  tentative: 'Belum dapat memastikan',
})

/**
 * Absensi aktual.
 * not_checked_in → present | late (check-in peserta, ditentukan waktu server)
 * not_checked_in → absent (otomatis saat absensi ditutup)
 * status apa pun → status lain hanya via koreksi Admin + alasan
 */
export const AttendanceStatus = defineEnum(
  { not_checked_in: 'Belum check-in', present: 'Hadir', late: 'Terlambat', excused: 'Izin', sick: 'Sakit', absent: 'Tidak hadir' },
  { countsAsAttended: (s) => s === 'present' || s === 'late' },
)

export const AttendanceMethod = defineEnum({ invitation_link: 'Tautan undangan (lama)', account: 'Akun', qr: 'Tautan/QR rapat', admin: 'Dicatat Admin' })

/**
 * State machine notulensi:
 * draft → pending_approval → approved | revision_required
 * revision_required → pending_approval; approved → published | revision_required
 */
const minuteTransitions = {
  draft: ['pending_approval'],
  pending_approval: ['approved', 'revision_required'],
  revision_required: ['pending_approval'],
  approved: ['published', 'revision_required'],
  published: [],
}
export const MinuteStatus = defineEnum(
  {
    draft: 'Draft',
    pending_approval: 'Menunggu persetujuan',
    approved: 'Disetujui',
    revision_required: 'Perlu revisi',
    published: 'Diterbitkan',
  },
  {
    allowedTransitions: (from) => minuteTransitions[from] ?? [],
    canTransitionTo: (from, to) => (minuteTransitions[from] ?? []).includes(to),
    isEditable: (s) => s === 'draft' || s === 'revision_required',
  },
)

export const RoleName = defineEnum({ admin: 'Admin', pimpinan: 'Pimpinan', notulis: 'Notulis', peserta: 'Peserta' })

export const TaskPriority = defineEnum({ low: 'Rendah', medium: 'Sedang', high: 'Tinggi', urgent: 'Mendesak' })

export const TaskStatus = defineEnum(
  { open: 'Belum dikerjakan', in_progress: 'Dalam proses', done: 'Selesai', cancelled: 'Dibatalkan' },
  { isClosed: (s) => s === 'done' || s === 'cancelled' },
)

/** Nama kelas morph Laravel, disimpan agar data tetap kompatibel dengan backend PHP. */
export const Morph = {
  User: 'App\\Models\\User',
  Meeting: 'App\\Models\\Meeting',
  MeetingParticipant: 'App\\Models\\MeetingParticipant',
  MeetingInvitation: 'App\\Models\\MeetingInvitation',
  MeetingAttendance: 'App\\Models\\MeetingAttendance',
  MeetingMinute: 'App\\Models\\MeetingMinute',
  MeetingAttachment: 'App\\Models\\MeetingAttachment',
  FollowUpTask: 'App\\Models\\FollowUpTask',
  Department: 'App\\Models\\Department',
  Position: 'App\\Models\\Position',
  SystemMessage: 'App\\Notifications\\SystemMessage',
}

/** class_basename() */
export const classBasename = (type) => (type ? String(type).split('\\').pop() : type)
