import { Bind, Controller, Dependencies, UseInterceptors } from '@nestjs/common'
import { config } from '../config'
import { PrismaService } from '../core/prisma.service'
import { AuditLogger } from '../core/audit.service'
import { Gate, can } from '../core/gate'
import { Auth } from '../core/guards'
import { abortUnless, forbidden, notFound, ValidationError } from '../core/http-errors'
import { endOfDay, iso, localToUtc, now, parseDate, startOfDay } from '../core/dates'
import { filled, toBool, toInt, validate } from '../core/validator'
import { paginate } from '../core/pagination'
import { StorageService, sendDownload } from '../core/storage.service'
import { MeetingStatus, Morph } from '../enums'
import { MeetingService } from '../services/meeting.service'
import { AttendanceService } from '../services/attendance.service'
import { alive, and, involving } from '../services/scopes'
import { activeUser, validateMeeting } from './meeting-request'
import { meetingDetailInclude, presentMeeting, presentMeetingListItem } from './presenters'
import { UploadedFileInterceptor, uploadRules } from './uploads'
import { Delete, Get, Patch, Post, Put, RequestArg, ResponseArg, findOrFail } from './routes'

@Controller('api/v1/meetings')
@Dependencies(PrismaService, Gate, MeetingService, AttendanceService)
export class MeetingController {
  constructor(prisma, gate, meetings, attendance) {
    this.prisma = prisma
    this.gate = gate
    this.meetings = meetings
    this.attendance = attendance
  }

  get db() {
    return this.prisma.db
  }

  @Get('')
  @Auth()
  @Bind(RequestArg())
  async index(req) {
    await this.gate.authorize(req.user, 'viewAny')
    const q = req.query
    await validate(q, {
      q: ['nullable', 'string', 'max:100'],
      status: ['nullable', `in:${MeetingStatus.values.join(',')}`],
      category: ['nullable', 'string', 'max:50'],
      type: ['nullable', 'in:online,offline,hybrid'],
      when: ['nullable', 'in:upcoming,today,past'],
      from: ['nullable', 'date_format:Y-m-d'],
      to: ['nullable', 'date_format:Y-m-d'],
      mine: ['nullable', 'boolean'],
      per_page: ['nullable', 'integer', 'min:5', 'max:100'],
    })
    const user = req.user
    const tz = config.rapatku.timezone
    const at = now()

    const filters = [alive]
    if (!can(user, 'meetings.view_all') || toBool(q.mine)) filters.push(involving(user.id))
    if (filled(q.q)) filters.push({ OR: [{ title: { contains: q.q } }, { code: { contains: q.q } }, { agenda: { contains: q.q } }] })
    if (filled(q.status)) filters.push({ status: q.status })
    if (filled(q.category)) filters.push({ category: q.category })
    if (filled(q.type)) filters.push({ type: q.type })
    if (filled(q.from)) filters.push({ start_at: { gte: startOfDay(q.from, tz) } })
    if (filled(q.to)) filters.push({ start_at: { lte: endOfDay(q.to, tz) } })

    let orderBy = [{ start_at: 'desc' }, { id: 'desc' }]
    if (q.when === 'upcoming') {
      filters.push({ end_at: { gte: at }, status: { not: 'cancelled' } })
      orderBy = [{ start_at: 'asc' }, { id: 'asc' }]
    } else if (q.when === 'today') {
      filters.push({ start_at: { gte: startOfDay(at, tz), lte: endOfDay(at, tz) } })
      orderBy = [{ start_at: 'asc' }, { id: 'asc' }]
    } else if (q.when === 'past') {
      filters.push({ end_at: { lt: at } })
    }

    const page = await paginate(
      this.db.meeting,
      {
        where: and(...filters),
        include: {
          leader: { select: { id: true, name: true } },
          participants: { where: { user_id: user.id }, include: { attendance: true } },
          _count: { select: { participants: true, attendances: { where: { status: { in: ['present', 'late'] } } } } },
        },
        orderBy,
      },
      req,
      toInt(q.per_page, 15),
    )
    return { data: page.items.map((m) => presentMeetingListItem(m, user)), links: page.links, meta: page.meta }
  }

  @Get('calendar')
  @Auth()
  @Bind(RequestArg())
  async calendar(req) {
    await this.gate.authorize(req.user, 'viewAny')
    const data = await validate(req.query, { start: ['required', 'date'], end: ['required', 'date', 'after:start'] })
    const events = await this.db.meeting.findMany({
      where: and(alive, can(req.user, 'meetings.view_all') ? {} : involving(req.user.id), {
        start_at: { lt: parseDate(data.end) },
        end_at: { gt: parseDate(data.start) },
      }),
      take: 1000,
      orderBy: { id: 'asc' },
    })
    return {
      data: events.map((m) => ({
        id: m.id,
        title: m.title,
        start: iso(m.start_at),
        end: iso(m.end_at),
        status: m.status,
        type: m.type,
        code: m.code,
        location: m.room || m.location,
      })),
    }
  }

  @Get('conflicts')
  @Auth()
  @Bind(RequestArg())
  async conflicts(req) {
    abortUnless(can(req.user, 'meetings.create') || can(req.user, 'meetings.update'), 403)
    const data = await validate(req.query, {
      date: ['required', 'date_format:Y-m-d'],
      start_time: ['required', 'date_format:H:i'],
      end_time: ['required', 'date_format:H:i'],
      timezone: ['required', `in:${Object.keys(config.rapatku.meeting.timezones).join(',')}`],
      room: ['nullable', 'string', 'max:100'],
      location: ['nullable', 'string', 'max:255'],
      user_ids: ['nullable', 'array'],
      'user_ids.*': ['integer'],
      exclude_id: ['nullable', 'integer'],
    })
    const start = localToUtc(`${data.date} ${data.start_time}`, data.timezone)
    const end = localToUtc(`${data.date} ${data.end_time}`, data.timezone)
    if (end <= start) return { data: [] }
    return {
      data: await this.meetings.conflicts(start, end, data.room ?? null, data.location ?? null, data.user_ids ?? [], data.exclude_id ?? null),
    }
  }

  @Post('', 201)
  @Auth()
  @Bind(RequestArg())
  async store(req) {
    if (!(await this.gate.allows(req.user, 'create'))) forbidden()
    const form = await validateMeeting(req.body, null, this.prisma)
    await this.guardConflicts(form)
    const meeting = await this.meetings.create(form.data, form.required ?? [], form.optional ?? [], form.publish, req.user)
    return {
      data: await this.detail(meeting.id, req.user),
      message: form.publish ? 'Rapat dijadwalkan.' : 'Rapat disimpan sebagai draft.',
    }
  }

  @Get(':meeting')
  @Auth()
  @Bind(RequestArg())
  async show(req) {
    const meeting = await this.find(req.params.meeting)
    await this.gate.authorize(req.user, 'view', meeting)
    return { data: await this.detail(meeting.id, req.user) }
  }

  @Put(':meeting')
  @Auth()
  @Bind(RequestArg())
  async update(req) {
    return this.doUpdate(req)
  }

  @Patch(':meeting')
  @Auth()
  @Bind(RequestArg())
  async patch(req) {
    return this.doUpdate(req)
  }

  async doUpdate(req) {
    const meeting = await this.find(req.params.meeting)
    if (!(await this.gate.allows(req.user, 'update', meeting))) forbidden()
    const form = await validateMeeting(req.body, meeting, this.prisma)
    await this.guardConflicts(form, meeting)
    await this.meetings.update(meeting, form.data, form.required, form.optional, form.publish, req.user)
    return { data: await this.detail(meeting.id, req.user), message: 'Perubahan rapat disimpan.' }
  }

  @Delete(':meeting')
  @Auth()
  @Bind(RequestArg())
  async destroy(req) {
    const meeting = await this.find(req.params.meeting)
    await this.gate.authorize(req.user, 'delete', meeting)
    await this.meetings.delete(meeting)
    return { message: 'Draft rapat dihapus.' }
  }

  @Post(':meeting/cancel')
  @Auth()
  @Bind(RequestArg())
  async cancel(req) {
    const meeting = await this.find(req.params.meeting)
    await this.gate.authorize(req.user, 'cancel', meeting)
    const data = await validate(req.body, { reason: ['required', 'string', 'min:5', 'max:500'] }, { attributes: { reason: 'alasan' } })
    await this.meetings.cancel(meeting, data.reason, req.user)
    return { data: await this.detail(meeting.id, req.user), message: 'Rapat dibatalkan dan peserta diberi tahu.' }
  }

  @Post(':meeting/status')
  @Auth()
  @Bind(RequestArg())
  async transition(req) {
    const meeting = await this.find(req.params.meeting)
    await this.gate.authorize(req.user, 'update', meeting)
    const data = await validate(req.body, { status: ['required', 'in:scheduled,draft,ongoing,completed'] })
    await this.meetings.transition(meeting, data.status, req.user)
    return { data: await this.detail(meeting.id, req.user), message: 'Status rapat diperbarui.' }
  }

  @Post(':meeting/participants')
  @Auth()
  @Bind(RequestArg())
  async participants(req) {
    const meeting = await this.find(req.params.meeting)
    await this.gate.authorize(req.user, 'manageParticipants', meeting)
    const active = activeUser(this.prisma)
    const data = await validate(
      req.body,
      {
        required_participant_ids: ['present', 'array'],
        'required_participant_ids.*': ['integer', 'distinct', active],
        optional_participant_ids: ['present', 'array'],
        'optional_participant_ids.*': ['integer', 'distinct', active],
      },
      {
        messages: {
          'required_participant_ids.*.distinct': 'Peserta tidak boleh ditambahkan dua kali.',
          'optional_participant_ids.*.distinct': 'Peserta tidak boleh ditambahkan dua kali.',
        },
      },
    )
    const required = (data.required_participant_ids ?? []).map(Number)
    const optional = (data.optional_participant_ids ?? []).map(Number)
    if (required.some((id) => optional.includes(id))) {
      throw ValidationError.withMessages({ optional_participant_ids: 'Peserta tidak boleh sekaligus wajib dan opsional.' })
    }
    await this.prisma.transaction(() => this.meetings.syncParticipants(meeting, required, optional))
    return { data: await this.detail(meeting.id, req.user), message: 'Daftar peserta diperbarui.' }
  }

  /** Bentrok jadwal = peringatan. Admin harus mengonfirmasi (acknowledge_conflicts) sebelum menyimpan. */
  async guardConflicts(form, meeting = null) {
    if (form.acknowledge) return
    const d = form.data
    const userIds = [...(form.required ?? []), ...(form.optional ?? []), d.leader_id, d.moderator_id, d.minute_taker_id].filter(Boolean)
    const conflicts = await this.meetings.conflicts(d.start_at, d.end_at, d.room, d.location, userIds, meeting?.id ?? null)
    if (conflicts.length) {
      throw new ValidationError({ conflicts: conflicts.map((c) => `${c.code} ${c.title}: ${c.reasons.join('; ')}`) })
    }
  }

  find(id) {
    return findOrFail(this.db.meeting, id, { where: alive })
  }

  async detail(id, user) {
    const meeting = await this.db.meeting.findUnique({ where: { id }, include: meetingDetailInclude })
    return presentMeeting(meeting, user, { gate: this.gate, attendance: this.attendance })
  }
}

/** Lampiran disimpan di disk privat; unduhan selalu melalui pemeriksaan otorisasi. */
@Controller('api/v1/meetings/:meeting/attachments')
@Dependencies(PrismaService, Gate, AuditLogger, StorageService)
export class MeetingAttachmentController {
  constructor(prisma, gate, audit, storage) {
    this.prisma = prisma
    this.gate = gate
    this.audit = audit
    this.storage = storage
  }

  @Post('', 201)
  @Auth()
  @UseInterceptors(UploadedFileInterceptor)
  @Bind(RequestArg())
  async store(req) {
    const meeting = await findOrFail(this.prisma.db.meeting, req.params.meeting, { where: alive })
    await this.gate.authorize(req.user, 'update', meeting)
    await validate({ file: req.file }, { file: uploadRules() }, { attributes: { file: 'lampiran' } })
    const file = req.file
    const relative = await this.storage.store(file, `meetings/${meeting.id}`)
    const attachment = await this.prisma.db.meetingAttachment.create({
      data: {
        meeting_id: meeting.id,
        disk: 'local',
        path: relative,
        original_name: [...file.originalname].slice(0, 255).join(''),
        mime_type: file.detectedMime ?? 'application/octet-stream',
        size: file.size,
        uploaded_by: req.user.id,
      },
    })
    await this.audit.log('attachment.uploaded', { type: Morph.MeetingAttachment, id: attachment.id }, { new: { name: attachment.original_name } })
    return {
      message: 'Lampiran diunggah.',
      data: { id: attachment.id, name: attachment.original_name, mime_type: attachment.mime_type, size: attachment.size },
    }
  }

  @Get(':attachment')
  @Auth()
  @Bind(RequestArg(), ResponseArg())
  async download(req, res) {
    const { meeting, attachment } = await this.resolve(req)
    await this.gate.authorize(req.user, 'view', meeting)
    if (!(await this.storage.exists(attachment.path))) notFound()
    await req.persistSession?.()
    sendDownload(res, await this.storage.read(attachment.path), attachment.original_name, attachment.mime_type)
  }

  @Delete(':attachment')
  @Auth()
  @Bind(RequestArg())
  async destroy(req) {
    const { meeting, attachment } = await this.resolve(req)
    await this.gate.authorize(req.user, 'update', meeting)
    await this.prisma.db.meetingAttachment.update({ where: { id: attachment.id }, data: { deleted_at: now() } })
    await this.audit.log('attachment.deleted', { type: Morph.MeetingAttachment, id: attachment.id }, { old: { name: attachment.original_name } })
    return { message: 'Lampiran dihapus.' }
  }

  async resolve(req) {
    const meeting = await findOrFail(this.prisma.db.meeting, req.params.meeting, { where: alive })
    const attachment = await findOrFail(this.prisma.db.meetingAttachment, req.params.attachment, { where: alive })
    if (attachment.meeting_id !== meeting.id) notFound()
    return { meeting, attachment }
  }
}
