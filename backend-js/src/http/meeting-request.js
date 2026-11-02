import { config } from '../config'
import { addDays, addHours, addMinutes, localToUtc, now } from '../core/dates'
import { exists, isIntegerLike, validate } from '../core/validator'
import { MeetingType } from '../enums'
import { LETTER_NATURES } from '../services/meeting-letter'

const ATTRIBUTES = {
  title: 'judul',
  category: 'kategori',
  agenda: 'agenda',
  date: 'tanggal',
  start_time: 'jam mulai',
  end_time: 'jam selesai',
  timezone: 'zona waktu',
  type: 'jenis rapat',
  online_link: 'link rapat',
  location: 'lokasi',
  room: 'ruangan',
  leader_id: 'pimpinan',
  moderator_id: 'moderator',
  minute_taker_id: 'notulis',
  confirmation_deadline: 'batas konfirmasi',
  attendance_open_at: 'waktu buka absensi',
  attendance_close_at: 'waktu tutup absensi',
  late_tolerance_minutes: 'toleransi terlambat',
  'required_participant_ids.*': 'peserta wajib',
  'optional_participant_ids.*': 'peserta opsional',
}

const MESSAGES = {
  'end_time.after': 'Jam selesai harus setelah jam mulai.',
  'online_link.required_if': 'Link rapat wajib diisi untuk rapat online atau hybrid.',
  'room.required_if': 'Ruangan wajib diisi untuk rapat tatap muka atau hybrid.',
  'required_participant_ids.*.distinct': 'Peserta tidak boleh ditambahkan dua kali.',
  'optional_participant_ids.*.distinct': 'Peserta tidak boleh ditambahkan dua kali.',
}

/** Rule::exists('users','id')->where('is_active', true)->whereNull('deleted_at') */
export const activeUser = (prisma) =>
  exists(async (v) => isIntegerLike(v) && Boolean(await prisma.db.user.findFirst({ where: { id: Number(v), is_active: true, deleted_at: null }, select: { id: true } })))

/**
 * Validasi server-side formulir rapat. Tanggal & jam dikirim dalam waktu lokal (zona rapat)
 * lalu dikonversi ke UTC di sini, sehingga browser tidak menentukan zona.
 *
 * @param meeting rapat yang diubah (null untuk rapat baru)
 * @returns {{ data: object, required: number[]|null, optional: number[]|null, publish: boolean, acknowledge: boolean }}
 */
export async function validateMeeting(input, meeting, prisma) {
  const m = config.rapatku.meeting
  const active = activeUser(prisma)
  const isUpdate = Boolean(meeting)
  const body = input ?? {}

  const tz = () => body.timezone
  const startAt = () => localToUtc(`${body.date} ${body.start_time}`, tz())
  const endAt = () => localToUtc(`${body.date} ${body.end_time}`, tz())
  const openAt = () => localToUtc(body.attendance_open_at, tz()) ?? addMinutes(startAt(), -m.default_attendance_open_before_minutes)
  const closeAt = () => localToUtc(body.attendance_close_at, tz()) ?? endAt()

  await validate(
    body,
    {
      title: ['required', 'string', 'max:255'],
      category: ['required', `in:${Object.keys(m.categories).join(',')}`],
      agenda: ['required', 'string', 'max:5000'],
      description: ['nullable', 'string', 'max:5000'],
      date: ['required', 'date_format:Y-m-d'],
      start_time: ['required', 'date_format:H:i'],
      end_time: ['required', 'date_format:H:i', 'after:start_time'],
      timezone: ['required', `in:${Object.keys(m.timezones).join(',')}`],
      type: ['required', `in:${MeetingType.values.join(',')}`],
      online_platform: ['nullable', 'string', 'max:50'],
      online_link: ['nullable', 'required_if:type,online,hybrid', 'url:https,http', 'max:500'],
      // Isian Lokasi dihapus dari formulir; Ruangan menjadi keterangan tempat yang wajib.
      location: ['nullable', 'string', 'max:255'],
      room: ['nullable', 'required_if:type,offline,hybrid', 'string', 'max:100'],
      leader_id: ['required', 'integer', active],
      moderator_id: ['nullable', 'integer', active],
      minute_taker_id: ['nullable', 'integer', active],
      required_participant_ids: [isUpdate ? 'sometimes' : 'present', 'array', 'max:500'],
      'required_participant_ids.*': ['integer', 'distinct', active],
      optional_participant_ids: [isUpdate ? 'sometimes' : 'present', 'array', 'max:500'],
      'optional_participant_ids.*': ['integer', 'distinct', active],
      confirmation_deadline: ['nullable', 'date_format:Y-m-d H:i'],
      attendance_open_at: ['nullable', 'date_format:Y-m-d H:i'],
      attendance_close_at: ['nullable', 'date_format:Y-m-d H:i'],
      late_tolerance_minutes: ['nullable', 'integer', 'min:0', 'max:180'],
      notes: ['nullable', 'string', 'max:5000'],
      letter_number: ['nullable', 'string', 'max:100'],
      letter_nature: ['nullable', `in:${LETTER_NATURES.join(',')}`],
      letter_attachment: ['nullable', 'string', 'max:100'],
      publish: ['sometimes', 'boolean'],
      acknowledge_conflicts: ['sometimes', 'boolean'],
    },
    {
      attributes: ATTRIBUTES,
      messages: MESSAGES,
      after: (errors) => {
        if (errors.hasAny(['date', 'start_time', 'end_time', 'timezone'])) return
        const start = startAt()
        const end = endAt()
        if (!start || !end) return

        const startChanged = !meeting || meeting.start_at.getTime() !== start.getTime()
        if (startChanged && start < now()) errors.add('date', 'Tanggal dan waktu mulai tidak boleh di masa lalu.')
        if (start > addDays(now(), m.max_days_ahead)) {
          errors.add('date', `Rapat hanya dapat dijadwalkan paling jauh ${m.max_days_ahead} hari ke depan.`)
        }

        const req = (body.required_participant_ids ?? []).map(Number)
        const opt = (body.optional_participant_ids ?? []).map(Number)
        if (Array.isArray(body.required_participant_ids) && Array.isArray(body.optional_participant_ids) && req.some((id) => opt.includes(id))) {
          errors.add('optional_participant_ids', 'Peserta tidak boleh sekaligus wajib dan opsional.')
        }

        const deadline = localToUtc(body.confirmation_deadline, tz())
        if (deadline && deadline > start) errors.add('confirmation_deadline', 'Batas konfirmasi harus sebelum rapat dimulai.')

        const open = openAt()
        const close = closeAt()
        if (!open || !close) return
        if (open >= close) errors.add('attendance_close_at', 'Waktu tutup absensi harus setelah waktu buka.')
        if (open < addDays(start, -1)) errors.add('attendance_open_at', 'Absensi paling cepat dibuka 24 jam sebelum rapat.')
        if (close > addHours(end, 6)) errors.add('attendance_close_at', 'Absensi paling lambat ditutup 6 jam setelah rapat selesai.')
      },
    },
  )

  const type = body.type
  const intOrNull = (v) => (v === null || v === undefined || v === '' || v === 0 || v === '0' ? null : Number(v))
  const data = {
    title: body.title,
    category: body.category,
    agenda: body.agenda,
    description: body.description ?? null,
    start_at: startAt(),
    end_at: endAt(),
    timezone: body.timezone,
    type,
    online_platform: MeetingType.requiresLink(type) ? (body.online_platform ?? null) : null,
    online_link: MeetingType.requiresLink(type) ? (body.online_link ?? null) : null,
    location: MeetingType.requiresLocation(type) ? (body.location ?? null) : null,
    room: MeetingType.requiresLocation(type) ? (body.room ?? null) : null,
    leader_id: Number(body.leader_id),
    moderator_id: intOrNull(body.moderator_id),
    minute_taker_id: intOrNull(body.minute_taker_id),
    confirmation_deadline: localToUtc(body.confirmation_deadline, tz()),
    attendance_open_at: openAt(),
    attendance_close_at: closeAt(),
    late_tolerance_minutes:
      body.late_tolerance_minutes === null || body.late_tolerance_minutes === undefined ? m.default_late_tolerance_minutes : Number(body.late_tolerance_minutes),
    notes: body.notes ?? null,
    letter_number: String(body.letter_number ?? '').trim() || null,
    letter_nature: body.letter_nature || 'biasa',
    letter_attachment: String(body.letter_attachment ?? '').trim() || null,
  }
  const ids = (key) => (key in body ? (body[key] ?? []).map(Number) : null)
  return {
    data,
    required: ids('required_participant_ids'),
    optional: ids('optional_participant_ids'),
    publish: [true, 1, '1', 'true'].includes(body.publish),
    acknowledge: [true, 1, '1', 'true'].includes(body.acknowledge_conflicts),
  }
}
