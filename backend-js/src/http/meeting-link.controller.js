import { Bind, Controller, Dependencies } from '@nestjs/common'
import { config } from '../config'
import { PrismaService } from '../core/prisma.service'
import { Throttle } from '../core/guards'
import { ApiError, abort, httpException, notFound } from '../core/http-errors'
import { addMinutes, fmt, iso, now } from '../core/dates'
import { hmacSha256, safeEqual } from '../core/crypto'
import { RateLimiter } from '../core/rate-limiter'
import { validate } from '../core/validator'
import { AttendanceStatus, MeetingStatus } from '../enums'
import { AttendanceService, normalizeSignature } from '../services/attendance.service'
import { MeetingLinkService } from '../services/meeting-link.service'
import { MeetingLetterService } from '../services/meeting-letter'
import { categoryLabel } from '../services/meeting-labels'
import { Get, Post, RequestArg, ResponseArg } from './routes'

const participantInclude = {
  user: { select: { id: true, name: true, nip: true, phone: true, position: { select: { name: true } } } },
  attendance: true,
}

const MAX_CODE_ATTEMPTS = 10
const CODE_LOCK_SECONDS = 600
const DEVICE_COOKIE_DAYS = 2

const digits = (v) => String(v ?? '').replace(/\D/g, '')

/** Kode verifikasi yang diterima: NIP / nomor induk utuh, 4 digit terakhir NIP, atau 4 digit terakhir No. HP. */
export function acceptedCodes(user) {
  const codes = new Set()
  const nip = String(user.nip ?? '').trim()
  if (nip) {
    codes.add(nip.toLowerCase())
    if (digits(nip).length >= 4) codes.add(digits(nip).slice(-4))
  }
  const phone = digits(user.phone)
  if (phone.length >= 4) codes.add(phone.slice(-4))
  return codes
}

/**
 * Tautan rapat publik (/rapat/:token) yang dibagikan Admin ke semua peserta, juga sebagai QR absen.
 * Peserta tidak login: memilih namanya, memasukkan kode verifikasi (NIP / 4 digit No. HP), lalu
 * konfirmasi kehadiran dan absen sendiri. Satu perangkat hanya dapat dipakai absen untuk satu nama per rapat.
 */
@Controller('api/v1/public/meetings/:token')
@Dependencies(PrismaService, AttendanceService, MeetingLinkService, MeetingLetterService)
export class PublicMeetingController {
  constructor(prisma, attendance, links, letters) {
    this.prisma = prisma
    this.attendance = attendance
    this.links = links
    this.letters = letters
  }

  @Get('')
  @Throttle('meetingLink')
  @Bind(RequestArg())
  async show(req) {
    const meeting = await this.resolve(req)
    const participants = await this.prisma.db.meetingParticipant.findMany({
      where: { meeting_id: meeting.id },
      include: participantInclude,
      orderBy: [{ user: { name: 'asc' } }],
    })
    return {
      data: {
        institution_name: config.rapatku.institution_name,
        letter: await this.letters.present(meeting),
        meeting: this.presentMeeting(meeting),
        attendance_window: this.attendance.windowState(meeting),
        late_after: iso(addMinutes(meeting.start_at, meeting.late_tolerance_minutes)),
        participants: participants.map((p) => ({
          id: p.id,
          name: p.user.name,
          position: p.user.position?.name ?? null,
          needs_code: this.needsCode(p),
        })),
      },
    }
  }

  /** Status kehadiran & konfirmasi peserta yang dipilih (tanpa data pribadi). */
  @Get('participants/:participant')
  @Throttle('meetingLink')
  @Bind(RequestArg())
  async status(req) {
    const meeting = await this.resolve(req)
    const participant = await this.participant(req, meeting)
    return { data: this.presentStatus(participant, meeting, req) }
  }

  /** Konfirmasi rencana kehadiran (hadir / tidak / belum pasti) sebelum rapat. */
  @Post('participants/:participant/confirm')
  @Throttle('meetingLink')
  @Bind(RequestArg())
  async confirm(req) {
    const meeting = await this.resolve(req)
    const participant = await this.participant(req, meeting)
    const data = await validate(
      req.body,
      { status: ['required', 'in:attending,not_attending,tentative'], note: ['nullable', 'string', 'max:500'], code: ['nullable', 'string', 'max:30'] },
      { attributes: { status: 'status konfirmasi', note: 'catatan', code: 'kode verifikasi' } },
    )
    this.verify(participant, data.code)
    const saved = await this.attendance.confirm({ ...participant, meeting }, data.status, data.note ?? null)
    return {
      message: 'Terima kasih, konfirmasi kehadiran tersimpan.',
      data: this.presentStatus({ ...participant, ...saved, user: participant.user, attendance: participant.attendance }, meeting, req),
    }
  }

  /** Absen mandiri. Waktu = jam server; satu perangkat untuk satu peserta per rapat. */
  @Post('participants/:participant/check-in')
  @Throttle('meetingLink')
  @Bind(RequestArg(), ResponseArg({ passthrough: true }))
  async checkIn(req, res) {
    const meeting = await this.resolve(req)
    const participant = await this.participant(req, meeting)
    const data = await validate(
      req.body ?? {},
      { code: ['nullable', 'string', 'max:30'], signature: ['nullable', 'string', 'max:20000'] },
      { attributes: { code: 'kode verifikasi', signature: 'tanda tangan' } },
    )
    const tz = meeting.timezone
    const name = participant.user.name
    const current = participant.attendance
    if (current?.checked_in_at) {
      throw httpException(409, `${name} sudah absen pukul ${fmt(current.checked_in_at, tz, 'HH:mm')}.`)
    }
    if (current && current.status !== 'not_checked_in') {
      throw httpException(409, `Kehadiran ${name} sudah dicatat Admin sebagai "${AttendanceStatus.label(current.status)}".`)
    }

    const deviceOwner = this.deviceParticipantId(req, meeting)
    if (deviceOwner && deviceOwner !== participant.id) {
      const other = await this.prisma.db.meetingParticipant.findUnique({ where: { id: deviceOwner }, include: { user: { select: { name: true } } } })
      throw httpException(
        409,
        `Perangkat ini sudah dipakai absen atas nama ${other?.user?.name ?? 'peserta lain'}. Satu perangkat hanya untuk satu peserta — gunakan ponsel Anda sendiri.`,
      )
    }
    this.verify(participant, data.code)
    const signature = normalizeSignature(data.signature)
    if (config.rapatku.attendance_signature && !signature) {
      throw new ApiError(422, '', {
        body: { message: 'Bubuhkan tanda tangan Anda pada kotak yang tersedia.', errors: { signature: ['Tanda tangan wajib diisi.'] } },
      })
    }

    const attendance = await this.attendance.checkIn({ ...participant, meeting }, 'qr', req, signature)
    res.cookie(this.deviceCookie(meeting), this.deviceValue(meeting, participant.id), {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.session.secure,
      path: '/',
      maxAge: DEVICE_COOKIE_DAYS * 86_400_000,
    })
    const time = fmt(attendance.checked_in_at, tz, 'HH:mm')
    return {
      message: attendance.status === 'late' ? `${name} tercatat hadir pukul ${time} (terlambat).` : `${name} tercatat hadir pukul ${time}.`,
      data: this.presentStatus({ ...participant, attendance }, meeting, req),
    }
  }

  needsCode(participant) {
    return Boolean(config.rapatku.attendance_code) && acceptedCodes(participant.user).size > 0
  }

  /** Cocokkan kode; salah berulang dikunci sementara per peserta (cegah tebak-tebakan). */
  verify(participant, code) {
    if (!this.needsCode(participant)) return
    const key = `meeting-code:${participant.id}`
    if (RateLimiter.tooManyAttempts(key, MAX_CODE_ATTEMPTS)) {
      const minutes = Math.ceil(RateLimiter.availableIn(key) / 60)
      const message = `Terlalu banyak kode salah. Coba lagi dalam ${minutes} menit atau hubungi Admin.`
      throw new ApiError(429, '', { body: { message, code: 'too_many_attempts' } })
    }
    const given = String(code ?? '').trim().toLowerCase()
    const ok = given !== '' && [...acceptedCodes(participant.user)].some((c) => safeEqual(c, given))
    if (!ok) {
      RateLimiter.hit(key, CODE_LOCK_SECONDS)
      throw httpException(422, given ? 'Kode verifikasi salah. Masukkan NIP/nomor induk atau 4 digit terakhir No. HP Anda.' : 'Masukkan kode verifikasi terlebih dahulu.')
    }
    RateLimiter.clear(key)
  }

  deviceCookie(meeting) {
    return `rapatku_absen_${meeting.id}`
  }

  deviceValue(meeting, participantId) {
    return `${participantId}.${hmacSha256(`rapatku:device:${meeting.id}:${participantId}`, config.app.key).slice(0, 32)}`
  }

  /** Peserta yang sudah absen dari perangkat ini (cookie bertanda tangan), atau null. */
  deviceParticipantId(req, meeting) {
    const raw = String(req.cookies?.[this.deviceCookie(meeting)] ?? '')
    const id = Number(raw.split('.')[0])
    if (!Number.isSafeInteger(id) || id <= 0) return null
    return safeEqual(this.deviceValue(meeting, id), raw) ? id : null
  }

  async participant(req, meeting) {
    const id = String(req.params.participant ?? '')
    if (!/^\d+$/.test(id)) notFound()
    const participant = await this.prisma.db.meetingParticipant.findFirst({
      where: { id: Number(id), meeting_id: meeting.id },
      include: participantInclude,
    })
    if (!participant) notFound()
    return participant
  }

  presentStatus(participant, meeting, req) {
    const window = this.attendance.windowState(meeting)
    const p = presentParticipant(participant)
    const deadline = meeting.confirmation_deadline ?? meeting.start_at
    const deviceOwner = this.deviceParticipantId(req, meeting)
    return {
      participant: p,
      needs_code: this.needsCode(participant),
      needs_signature: Boolean(config.rapatku.attendance_signature),
      attendance_window: window,
      can_check_in: window.state === 'open' && p.attendance_status === 'not_checked_in',
      device_used_by_other: Boolean(deviceOwner && deviceOwner !== participant.id),
      confirmation: {
        deadline: iso(deadline),
        open: !MeetingStatus.isFinal(meeting.status) && now() <= deadline,
        allow_tentative: Boolean(config.rapatku.invitation.allow_tentative),
      },
    }
  }

  async resolve(req) {
    const id = this.links.meetingIdFrom(req.params.token)
    if (!id) notFound()
    const meeting = await this.prisma.db.meeting.findFirst({
      where: { id, deleted_at: null },
      include: { leader: { select: { id: true, name: true, position: { select: { name: true } } } } },
    })
    if (!meeting) notFound()
    if (meeting.status === 'draft') abort(404, 'Undangan rapat ini belum diterbitkan.')
    return meeting
  }

  presentMeeting(meeting) {
    const tz = meeting.timezone
    const cancelled = meeting.status === 'cancelled'
    return {
      id: meeting.id,
      code: meeting.code,
      title: meeting.title,
      category_label: categoryLabel(meeting.category),
      agenda: meeting.agenda,
      description: meeting.description,
      start_at: iso(meeting.start_at),
      end_at: iso(meeting.end_at),
      date: fmt(meeting.start_at, tz, 'yyyy-MM-dd'),
      timezone: tz,
      type: meeting.type,
      online_platform: cancelled ? null : meeting.online_platform,
      online_link: cancelled ? null : meeting.online_link,
      location: meeting.location,
      room: meeting.room,
      leader: meeting.leader?.name ?? null,
      leader_position: meeting.leader?.position?.name ?? null,
      issued_at: iso(meeting.created_at),
      status: meeting.status,
      cancel_reason: meeting.cancel_reason,
      notes: meeting.notes,
    }
  }
}

function presentParticipant(p) {
  return {
    id: p.id,
    name: p.user.name,
    position: p.user.position?.name ?? null,
    is_required: p.is_required,
    meeting_role: p.meeting_role,
    confirmation_status: p.confirmation_status,
    confirmation_note: p.confirmation_note ?? null,
    attendance_status: p.attendance?.status ?? 'not_checked_in',
    checked_in_at: iso(p.attendance?.checked_in_at),
  }
}
