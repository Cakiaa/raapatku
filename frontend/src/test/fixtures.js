// Data uji (fixture) — hanya dipakai di test, tidak pernah di halaman operasional.
const ADMIN_PERMS = [
  'dashboard.view', 'meetings.view_all', 'meetings.view_assigned', 'meetings.create', 'meetings.update',
  'participants.manage', 'invitations.send', 'attendance.view', 'users.manage', 'reports.view',
  'master.manage', 'minutes.view', 'followups.view_own', 'followups.view_all', 'followups.manage', 'minutes.read_published',
  'minutes.write', 'minutes.submit', 'minutes.publish', 'reports.export', 'audit.view', 'attendance.correct', 'attendance.qr_manage',
  'meetings.delete', 'meetings.cancel', 'attendance.checkin',
]

export const adminUser = {
  id: 1,
  name: 'Admin RapatKu',
  email: 'admin@rapatku.test',
  roles: [{ name: 'admin', display_name: 'Admin' }],
  permissions: ADMIN_PERMS,
  department: null,
  position: null,
}

export const pesertaUser = {
  id: 5,
  name: 'Ahmad Fauzi, S.Pd.',
  email: 'guru1@rapatku.test',
  roles: [{ name: 'peserta', display_name: 'Peserta' }],
  permissions: ['meetings.view_assigned', 'attendance.checkin', 'minutes.read_published', 'followups.view_own'],
  department: { id: 7, name: 'Dewan Guru' },
  position: { id: 4, name: 'Guru' },
}

export const references = {
  institution_name: 'SMA Negeri Contoh',
  timezone: 'Asia/Jakarta',
  meeting_statuses: [
    { value: 'draft', label: 'Draft' },
    { value: 'scheduled', label: 'Terjadwal' },
  ],
  meeting_categories: [{ value: 'rapat_guru', label: 'Rapat Dewan Guru' }],
  meeting_types: [
    { value: 'online', label: 'Online' },
    { value: 'offline', label: 'Tatap muka' },
    { value: 'hybrid', label: 'Hybrid' },
  ],
  meeting_platforms: ['Google Meet', 'Zoom'],
  confirmation_statuses: [
    { value: 'pending', label: 'Belum konfirmasi' },
    { value: 'attending', label: 'Akan hadir' },
  ],
  minute_statuses: [{ value: 'draft', label: 'Draft' }],
  task_statuses: [{ value: 'open', label: 'Belum dikerjakan' }],
  attendance_statuses: [
    { value: 'present', label: 'Hadir' },
    { value: 'late', label: 'Terlambat' },
  ],
  task_priorities: [{ value: 'high', label: 'Tinggi' }],
}

export const dashboard = {
  generated_at: '2026-10-22T03:00:00+00:00',
  timezone: 'Asia/Jakarta',
  stats: {
    total_meetings: 12,
    today_meetings: 1,
    upcoming_meetings: 4,
    completed_meetings: 7,
    required_participants_today: 18,
    attended_today: 11,
    not_checked_in_today: 7,
    minutes_pending_approval: 2,
    overdue_follow_ups: 3,
  },
  upcoming: [
    {
      id: 10,
      code: 'RPT-202610-0010',
      title: 'Rapat Evaluasi Tengah Semester',
      start_at: '2026-10-22T06:00:00+00:00',
      end_at: '2026-10-22T08:00:00+00:00',
      timezone: 'Asia/Jakarta',
      type: 'offline',
      status: 'scheduled',
      location: 'Ruang Rapat Utama',
    },
  ],
  calendar: [],
  meeting_trend: [
    { month: '2026-05', total: 1, completed: 1, cancelled: 0 },
    { month: '2026-06', total: 2, completed: 2, cancelled: 0 },
    { month: '2026-07', total: 0, completed: 0, cancelled: 0 },
    { month: '2026-08', total: 3, completed: 2, cancelled: 1 },
    { month: '2026-09', total: 2, completed: 2, cancelled: 0 },
    { month: '2026-10', total: 4, completed: 0, cancelled: 0 },
  ],
  attendance_last_30_days: { present: 20, late: 3 },
  pending_minutes: [
    { id: 3, meeting_id: 8, meeting_title: 'Rapat Persiapan PTS', meeting_code: 'RPT-202610-0008', submitted_at: '2026-10-20T03:00:00+00:00' },
  ],
  overdue_tasks: [],
}

const LETTER = {
  institution_name: 'SMA Negeri Contoh', parent: null, address: 'Jl. Pendidikan No. 1', phone: null, email: null, website: 'sekolah.sch.id',
  city: 'Sidoarjo', number: '010/UND/X/2026', nature: 'Penting', attachment: '-', opening: null, closing: null,
  signer: { title: 'Kepala Sekolah SMA Negeri Contoh', name: 'Dra. Siti Rahmawati', nip: null },
}

/** Tautan rapat publik (respons GET /public/meetings/{token}). */
export function meetingLinkFixture(overrides = {}) {
  const base = {
    institution_name: 'SMA Negeri Contoh',
    letter: LETTER,
    meeting: {
      id: 10, code: 'RPT-202610-0010', title: 'Rapat Evaluasi Tengah Semester', category_label: 'Rapat Dewan Guru',
      agenda: '1. Pembukaan\n2. Evaluasi', description: null, start_at: '2026-10-23T06:00:00+00:00', end_at: '2026-10-23T08:00:00+00:00',
      date: '2026-10-23', timezone: 'Asia/Jakarta', type: 'offline', online_platform: null, online_link: null,
      location: 'Gedung Utama', room: 'Ruang Rapat 1', leader: 'Dra. Siti Rahmawati', leader_position: 'Kepala Sekolah',
      issued_at: '2026-10-20T03:00:00+00:00', status: 'scheduled', cancel_reason: null, notes: null,
    },
    attendance_window: { state: 'open', opens_at: '2026-10-23T05:30:00+00:00', closes_at: '2026-10-23T08:00:00+00:00', server_time: '2026-10-23T05:40:00+00:00' },
    late_after: '2026-10-23T06:15:00+00:00',
    participants: [
      { id: 21, name: 'Ahmad Fauzi, S.Pd.', position: 'Guru', needs_code: true },
      { id: 22, name: 'Dewi Lestari', position: 'Guru', needs_code: false },
    ],
  }
  return { ...base, ...overrides, meeting: { ...base.meeting, ...overrides.meeting } }
}

/** Status peserta pada tautan rapat (respons GET /public/meetings/{token}/participants/{id}). */
export function participantStatusFixture(overrides = {}) {
  const base = {
    participant: {
      id: 21, name: 'Ahmad Fauzi, S.Pd.', position: 'Guru', is_required: true, meeting_role: 'peserta',
      confirmation_status: 'pending', confirmation_note: null, attendance_status: 'not_checked_in', checked_in_at: null,
    },
    needs_code: true,
    attendance_window: { state: 'open', opens_at: '2026-10-23T05:30:00+00:00', closes_at: '2026-10-23T08:00:00+00:00', server_time: '2026-10-23T05:40:00+00:00' },
    can_check_in: true,
    device_used_by_other: false,
    confirmation: { deadline: '2026-10-23T06:00:00+00:00', open: true, allow_tentative: true },
  }
  return { ...base, ...overrides, participant: { ...base.participant, ...overrides.participant } }
}

/** Daftar hadir cetak (respons GET /meetings/{id}/attendance-sheet). */
export function attendanceSheetFixture() {
  return {
    letter: LETTER,
    meeting: {
      id: 10, code: 'RPT-202610-0010', title: 'Rapat Evaluasi Tengah Semester', category_label: 'Rapat Dewan Guru', agenda: 'Evaluasi',
      start_at: '2026-10-23T06:00:00+00:00', end_at: '2026-10-23T08:00:00+00:00', timezone: 'Asia/Jakarta', type: 'offline',
      place: 'Ruang Rapat 1, Gedung Utama', online_platform: null, leader: 'Drs. Bambang', minute_taker: null, status: 'completed',
    },
    recap: { total: 2, attended: 1, by_status: { present: 1, late: 0, excused: 0, sick: 0, absent: 0, not_checked_in: 1 } },
    printed_at: '2026-10-23T09:00:00+00:00',
    rows: [
      { participant_id: 1, name: 'Dra. Siti Rahmawati', nip: null, position: 'Kepala Sekolah', status: 'present', time: '13:02', checked_in_at: '2026-10-23T06:02:00+00:00', note: null },
      { participant_id: 2, name: 'Ahmad Fauzi, S.Pd.', nip: null, position: 'Guru', status: 'not_checked_in', time: null, checked_in_at: null, note: null },
    ],
  }
}
