import { Bind, Controller, Dependencies } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service'
import { Gate, can } from '../core/gate'
import { Auth } from '../core/guards'
import { abortUnless, notFound } from '../core/http-errors'
import { fmt, iso, now } from '../core/dates'
import { validate } from '../core/validator'
import { AttendanceStatus } from '../enums'
import { AttendanceService } from '../services/attendance.service'
import { MeetingLetterService } from '../services/meeting-letter'
import { categoryLabel } from '../services/meeting-labels'
import { alive } from '../services/scopes'
import { Get, Post, RequestArg, findOrFail } from './routes'

@Controller('api/v1')
@Dependencies(PrismaService, Gate, AttendanceService, MeetingLetterService)
export class AttendanceController {
  constructor(prisma, gate, attendance, letters) {
    this.prisma = prisma
    this.gate = gate
    this.attendance = attendance
    this.letters = letters
  }

  get db() {
    return this.prisma.db
  }

  meeting(req) {
    return findOrFail(this.db.meeting, req.params.meeting, { where: alive })
  }

  /** Rekap & daftar absensi satu rapat (Admin, atau Pimpinan rapat tersebut). */
  @Get('meetings/:meeting/attendance')
  @Auth()
  @Bind(RequestArg())
  async index(req) {
    const meeting = await this.meeting(req)
    await this.gate.authorize(req.user, 'viewAttendance', meeting)
    const participants = await this.db.meetingParticipant.findMany({
      where: { meeting_id: meeting.id },
      include: {
        user: { select: { id: true, name: true, position: { select: { name: true } }, department: { select: { name: true } } } },
        attendance: { include: { corrector: { select: { id: true, name: true } } } },
      },
      orderBy: [{ is_required: 'desc' }, { id: 'asc' }],
    })
    return {
      data: {
        recap: await this.attendance.recap(meeting),
        window: this.attendance.windowState(meeting),
        participants: participants.map((p) => ({
          participant_id: p.id,
          user: { id: p.user.id, name: p.user.name, position: p.user.position?.name ?? null, department: p.user.department?.name ?? null },
          is_required: p.is_required,
          meeting_role: p.meeting_role,
          confirmation_status: p.confirmation_status,
          status: p.attendance?.status ?? 'not_checked_in',
          checked_in_at: iso(p.attendance?.checked_in_at),
          method: p.attendance?.method ?? null,
          corrected_by: p.attendance?.corrector?.name ?? null,
          corrected_at: iso(p.attendance?.corrected_at),
          correction_reason: p.attendance?.correction_reason ?? null,
          note: p.attendance?.note ?? null,
        })),
      },
    }
  }

  /** Data daftar hadir siap cetak: kop, rincian rapat, peserta (urut jabatan lalu nama), dan penanda tangan. */
  @Get('meetings/:meeting/attendance-sheet')
  @Auth()
  @Bind(RequestArg())
  async sheet(req) {
    const meeting = await this.db.meeting.findFirst({
      where: { id: (await this.meeting(req)).id },
      include: { leader: { select: { name: true } }, minute_taker: { select: { name: true } } },
    })
    await this.gate.authorize(req.user, 'viewAttendance', meeting)
    const participants = await this.db.meetingParticipant.findMany({
      where: { meeting_id: meeting.id },
      include: { user: { select: { name: true, nip: true, position: { select: { name: true, level: true } } } }, attendance: true },
    })
    participants.sort(
      (a, b) =>
        (a.user.position?.level ?? 9999) - (b.user.position?.level ?? 9999) || a.user.name.localeCompare(b.user.name, 'id'),
    )
    const tz = meeting.timezone
    return {
      data: {
        letter: await this.letters.present(meeting),
        meeting: {
          id: meeting.id,
          code: meeting.code,
          title: meeting.title,
          category_label: categoryLabel(meeting.category),
          agenda: meeting.agenda,
          start_at: iso(meeting.start_at),
          end_at: iso(meeting.end_at),
          timezone: tz,
          type: meeting.type,
          place: [meeting.room, meeting.location].filter(Boolean).join(', ') || null,
          online_platform: meeting.online_platform,
          leader: meeting.leader?.name ?? null,
          minute_taker: meeting.minute_taker?.name ?? null,
          status: meeting.status,
        },
        recap: await this.attendance.recap(meeting),
        printed_at: iso(now()),
        rows: participants.map((p) => ({
          participant_id: p.id,
          name: p.user.name,
          nip: p.user.nip ?? null,
          position: p.user.position?.name ?? null,
          is_required: p.is_required,
          meeting_role: p.meeting_role,
          confirmation_status: p.confirmation_status,
          status: p.attendance?.status ?? 'not_checked_in',
          checked_in_at: iso(p.attendance?.checked_in_at),
          time: p.attendance?.checked_in_at ? fmt(p.attendance.checked_in_at, tz, 'HH:mm') : null,
          note: p.attendance?.note ?? p.attendance?.correction_reason ?? null,
          signature: p.attendance?.signature ?? null,
        })),
      },
    }
  }

  @Post('meetings/:meeting/attendance/:participant/correction')
  @Auth()
  @Bind(RequestArg())
  async correct(req) {
    const meeting = await this.meeting(req)
    const participant = await findOrFail(this.db.meetingParticipant, req.params.participant, { include: { attendance: true } })
    if (participant.meeting_id !== meeting.id) notFound()
    await this.gate.authorize(req.user, 'correctAttendance', meeting)
    const data = await validate(
      req.body,
      {
        status: ['required', `in:${AttendanceStatus.values.join(',')}`],
        reason: ['required', 'string', 'min:5', 'max:500'],
        note: ['nullable', 'string', 'max:500'],
      },
      { attributes: { reason: 'alasan koreksi' } },
    )
    const attendance =
      participant.attendance ??
      (await this.db.meetingAttendance.create({
        data: { meeting_participant_id: participant.id, meeting_id: meeting.id, user_id: participant.user_id, status: 'not_checked_in' },
      }))
    await this.attendance.correct(attendance, data.status, data.reason, data.note ?? null, req.user)
    return { message: 'Absensi dikoreksi dan tercatat di audit log.' }
  }

  /** Konfirmasi kehadiran oleh peserta yang login (alternatif dari tautan undangan). */
  @Post('meetings/:meeting/confirm')
  @Auth()
  @Bind(RequestArg())
  async confirm(req) {
    const meeting = await this.meeting(req)
    const participant = await this.myParticipant(req, meeting)
    const data = await validate(req.body, { status: ['required', 'in:attending,not_attending,tentative'], note: ['nullable', 'string', 'max:500'] })
    await this.attendance.confirm(participant, data.status, data.note ?? null)
    return { message: 'Konfirmasi kehadiran disimpan.', data: { confirmation_status: data.status } }
  }

  @Post('meetings/:meeting/check-in')
  @Auth()
  @Bind(RequestArg())
  async checkIn(req) {
    const meeting = await this.meeting(req)
    abortUnless(can(req.user, 'attendance.checkin'), 403)
    const participant = await this.myParticipant(req, meeting)
    const attendance = await this.attendance.checkIn(participant, 'account', req)
    return checkedInResponse(attendance, meeting)
  }

  async myParticipant(req, meeting) {
    const participant = await this.db.meetingParticipant.findFirst({ where: { meeting_id: meeting.id, user_id: req.user.id } })
    abortUnless(participant, 403, 'Anda tidak terdaftar sebagai peserta rapat ini.')
    return { ...participant, meeting }
  }
}

function checkedInResponse(attendance, meeting) {
  const time = fmt(attendance.checked_in_at, meeting.timezone, 'HH:mm')
  return {
    message: attendance.status === 'late' ? `Check-in tercatat pukul ${time} (terlambat).` : `Check-in tercatat pukul ${time}.`,
    data: { meeting: { id: meeting.id, title: meeting.title }, status: attendance.status, checked_in_at: iso(attendance.checked_in_at) },
  }
}
