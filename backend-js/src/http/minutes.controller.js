import { Bind, Controller, Dependencies } from '@nestjs/common'
import { config } from '../config'
import { PrismaService } from '../core/prisma.service'
import { Gate, can, canApproveMinute } from '../core/gate'
import { Auth } from '../core/guards'
import { abortUnless, forbidden } from '../core/http-errors'
import { iso } from '../core/dates'
import { exists, filled, isIntegerLike, toBool, validate } from '../core/validator'
import { paginate, shortMeta } from '../core/pagination'
import { sendDownload } from '../core/storage.service'
import { MinuteStatus } from '../enums'
import { MinuteService, minuteInclude } from '../services/minute.service'
import { ArchiveService } from '../services/archive.service'
import { MinuteApiService } from '../services/minute-api.service'
import { ExportService, MIME } from '../services/export.service'
import { alive, and, involving } from '../services/scopes'
import { presentMinute } from './presenters'
import { Get, Post, Put, RequestArg, ResponseArg, findOrFail } from './routes'

@Controller('api/v1')
@Dependencies(PrismaService, Gate, MinuteService, ExportService, ArchiveService, MinuteApiService)
export class MinuteController {
  constructor(prisma, gate, minutes, exporter, archive, api) {
    this.prisma = prisma
    this.gate = gate
    this.minutes = minutes
    this.exporter = exporter
    this.archive = archive
    this.api = api
  }

  get db() {
    return this.prisma.db
  }

  /** Daftar notulensi lintas rapat (halaman Notulensi). */
  @Get('minutes')
  @Auth()
  @Bind(RequestArg())
  async index(req) {
    const q = req.query
    await validate(q, { status: ['nullable', `in:${MinuteStatus.values.join(',')}`], action: ['nullable', 'boolean'], q: ['nullable', 'string', 'max:100'] })
    const user = req.user
    const seeAll = can(user, 'meetings.view_all') && can(user, 'minutes.view')

    const meetingFilter = and(alive, seeAll ? {} : involving(user.id))
    const filters = [alive, { meeting: { is: meetingFilter } }]
    if (!can(user, 'minutes.view')) filters.push({ status: 'published' })
    if (filled(q.status)) filters.push({ status: q.status })
    if (filled(q.q)) filters.push({ meeting: { is: { OR: [{ title: { contains: q.q } }, { code: { contains: q.q } }] } } })
    if (toBool(q.action)) {
      // "Perlu tindakan saya": pimpinan → menunggu persetujuan; notulis → draft/revisi; admin → siap terbit.
      const or = [
        { status: 'pending_approval', meeting: { is: { leader_id: user.id } } },
        { status: { in: ['draft', 'revision_required'] }, meeting: { is: { minute_taker_id: user.id } } },
      ]
      if (can(user, 'minutes.publish')) or.push({ status: 'approved' })
      if (config.rapatku.admin_only_login && can(user, 'minutes.publish')) or.push({ status: 'pending_approval' })
      filters.push({ OR: or })
    }

    const page = await paginate(
      this.db.meetingMinute,
      {
        where: and(...filters),
        include: { meeting: { include: { leader: { select: { name: true } } } }, minute_taker: { select: { name: true } } },
        orderBy: [{ updated_at: 'desc' }, { id: 'asc' }],
      },
      req,
      15,
    )

    // Rapat selesai yang belum punya notulensi (untuk notulis/admin).
    const missing = can(user, 'minutes.write')
      ? await this.db.meeting.findMany({
          where: {
            ...alive,
            status: 'completed',
            NOT: { minute: { is: { deleted_at: null } } },
            ...(can(user, 'meetings.view_all') ? {} : { minute_taker_id: user.id }),
          },
          orderBy: { start_at: 'desc' },
          take: 10,
          select: { id: true, code: true, title: true, start_at: true, timezone: true },
        })
      : []

    return {
      data: page.items.map((m) => ({
        id: m.id,
        status: m.status,
        meeting: { id: m.meeting.id, code: m.meeting.code, title: m.meeting.title, start_at: iso(m.meeting.start_at), timezone: m.meeting.timezone, leader: m.meeting.leader?.name ?? null },
        minute_taker: m.minute_taker?.name ?? null,
        submitted_at: iso(m.submitted_at),
        published_at: iso(m.published_at),
        updated_at: iso(m.updated_at),
      })),
      meta: shortMeta(page.meta),
      missing: missing.map((m) => ({ id: m.id, code: m.code, title: m.title, start_at: iso(m.start_at), timezone: m.timezone })),
    }
  }

  @Get('meetings/:meeting/minutes')
  @Auth()
  @Bind(RequestArg())
  async show(req) {
    const meeting = await findOrFail(this.db.meeting, req.params.meeting, { where: alive })
    await this.gate.authorize(req.user, 'viewMinutes', meeting)
    const minute = await this.db.meetingMinute.findFirst({ where: { meeting_id: meeting.id, deleted_at: null } })
    if (!minute || (!this.privileged(req.user, meeting) && minute.status !== 'published')) {
      return {
        data: null,
        can_create: await this.gate.allows(req.user, 'writeMinutes', meeting),
        templates: Object.entries(config.rapatku.minute_templates).map(([value, t]) => ({ value, label: t.label })),
        message: minute ? 'Notulensi belum diterbitkan.' : 'Notulensi belum dibuat.',
      }
    }
    return { data: await this.present(minute.id, req.user) }
  }

  @Post('meetings/:meeting/minutes', 201)
  @Auth()
  @Bind(RequestArg())
  async store(req) {
    const meeting = await findOrFail(this.db.meeting, req.params.meeting, { where: alive })
    await this.gate.authorize(req.user, 'writeMinutes', meeting)
    const data = await validate(req.body, { template: ['nullable', `in:${Object.keys(config.rapatku.minute_templates).join(',')}`] })
    const minute = await this.minutes.create(meeting, data.template ?? 'umum', req.user)
    return { message: 'Draft notulensi dibuat.', data: await this.present(minute.id, req.user) }
  }

  @Put('minutes/:minute')
  @Auth()
  @Bind(RequestArg())
  async update(req) {
    const minute = await this.findMinute(req)
    await this.gate.authorize(req.user, 'writeMinutes', minute.meeting)
    const active = exists(async (v) => isIntegerLike(v) && Boolean(await this.db.user.findFirst({ where: { id: Number(v), is_active: true }, select: { id: true } })))
    const data = await validate(
      req.body,
      {
        lock: ['nullable', 'string'],
        discussion_summary: ['sometimes', 'nullable', 'string', 'max:50000'],
        issues: ['sometimes', 'nullable', 'string', 'max:20000'],
        proposals: ['sometimes', 'nullable', 'string', 'max:20000'],
        conclusion: ['sometimes', 'nullable', 'string', 'max:20000'],
        attendance_notes: ['sometimes', 'nullable', 'string', 'max:5000'],
        decisions: ['sometimes', 'array', 'max:50'],
        'decisions.*.id': ['nullable', 'integer'],
        'decisions.*.title': ['required', 'string', 'max:255'],
        'decisions.*.description': ['nullable', 'string', 'max:5000'],
        action_items: ['sometimes', 'array', 'max:100'],
        'action_items.*.title': ['required', 'string', 'max:255'],
        'action_items.*.description': ['nullable', 'string', 'max:2000'],
        'action_items.*.assignee_id': ['required', 'integer', active],
        'action_items.*.due_date': ['required', 'date_format:Y-m-d'],
        'action_items.*.priority': ['nullable', 'in:low,medium,high,urgent'],
        'action_items.*.decision_index': ['nullable', 'integer', 'min:0'],
      },
      {
        attributes: {
          'decisions.*.title': 'judul keputusan',
          'action_items.*.title': 'judul tugas',
          'action_items.*.assignee_id': 'penanggung jawab',
          'action_items.*.due_date': 'tenggat',
        },
      },
    )
    const saved = await this.minutes.update(minute, data, data.lock ?? null, req.user)
    return { message: 'Tersimpan.', data: await this.present(saved.id, req.user) }
  }

  @Post('minutes/:minute/submit')
  @Auth()
  @Bind(RequestArg())
  async submit(req) {
    const minute = await this.findMinute(req)
    await this.gate.authorize(req.user, 'writeMinutes', minute.meeting)
    abortUnless(can(req.user, 'minutes.submit'), 403)
    return this.respond(await this.minutes.submit(minute, req.user), 'Notulensi diajukan ke pimpinan rapat.', req.user)
  }

  @Post('minutes/:minute/approve')
  @Auth()
  @Bind(RequestArg())
  async approve(req) {
    const minute = await this.findMinute(req)
    this.authorizeLeader(req, minute)
    return this.respond(await this.minutes.approve(minute, req.user), 'Notulensi disetujui.', req.user)
  }

  @Post('minutes/:minute/request-revision')
  @Auth()
  @Bind(RequestArg())
  async requestRevision(req) {
    const minute = await this.findMinute(req)
    this.authorizeLeader(req, minute)
    const data = await validate(req.body, { note: ['required', 'string', 'min:5', 'max:2000'] }, { attributes: { note: 'catatan revisi' } })
    return this.respond(await this.minutes.requestRevision(minute, data.note, req.user), 'Permintaan revisi dikirim ke notulis.', req.user)
  }

  @Post('minutes/:minute/publish')
  @Auth()
  @Bind(RequestArg())
  async publish(req) {
    const minute = await this.findMinute(req)
    abortUnless(can(req.user, 'minutes.publish'), 403)
    await this.gate.authorize(req.user, 'view', minute.meeting)
    const published = await this.minutes.publish(minute, req.user)
    // Setelah commit; gagal/lambat = dicoba ulang penjadwal, penerbitan tetap berhasil.
    this.archive.dispatch(published.id)
    this.api.dispatch(published.id)
    return this.respond(published, 'Notulensi diterbitkan. Tindak lanjut dibuat dan peserta diberi tahu.', req.user)
  }

  @Get('minutes/:minute/revisions')
  @Auth()
  @Bind(RequestArg())
  async revisions(req) {
    const minute = await this.findMinute(req)
    abortUnless(this.privileged(req.user, minute.meeting), 403)
    const rows = await this.db.meetingMinuteRevision.findMany({
      where: { meeting_minute_id: minute.id },
      include: { author: { select: { id: true, name: true } } },
      orderBy: { version: 'desc' },
    })
    return {
      data: rows.map((r) => ({
        id: r.id,
        version: r.version,
        status: r.status,
        change_note: r.change_note,
        author: r.author?.name ?? null,
        created_at: iso(r.created_at),
        snapshot: r.snapshot,
      })),
    }
  }

  @Get('minutes/:minute/export')
  @Auth()
  @Bind(RequestArg(), ResponseArg())
  async export(req, res) {
    const minute = await this.findMinute(req)
    const meeting = minute.meeting
    await this.gate.authorize(req.user, 'viewMinutes', meeting)
    abortUnless(this.privileged(req.user, meeting) || minute.status === 'published', 403)
    const { format } = await validate(req.query, { format: ['required', 'in:pdf,docx'] })
    const data = await this.minutes.exportData(minute.id)
    const name = `notulensi-${meeting.code}`
    const buffer = format === 'pdf' ? await this.exporter.minutePdf(data) : await this.exporter.minuteDocx(data)
    await req.persistSession?.()
    sendDownload(res, buffer, this.exporter.filename(name, format), MIME[format])
  }

  /** Pimpinan/notulis rapat ini atau Admin dengan izin melihat semua status. */
  privileged(user, meeting) {
    return can(user, 'minutes.view') && (can(user, 'meetings.view_all') || [meeting.leader_id, meeting.minute_taker_id].includes(user.id))
  }

  authorizeLeader(req, minute) {
    abortUnless(
      canApproveMinute(req.user, minute.meeting),
      403,
      'Hanya pimpinan rapat ini yang dapat menyetujui atau meminta revisi.',
    )
  }

  async findMinute(req) {
    const minute = await findOrFail(this.db.meetingMinute, req.params.minute, { where: alive, include: { meeting: true } })
    if (!minute.meeting || minute.meeting.deleted_at) forbidden()
    return minute
  }

  async present(id, user) {
    const minute = await this.db.meetingMinute.findUnique({ where: { id }, include: minuteInclude })
    return presentMinute(minute, user, { gate: this.gate, minutes: this.minutes, prisma: this.prisma })
  }

  async respond(minute, message, user) {
    return { message, data: await this.present(minute.id, user) }
  }
}
