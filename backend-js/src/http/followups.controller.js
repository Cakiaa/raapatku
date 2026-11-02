import { Bind, Controller, Dependencies, UseInterceptors } from '@nestjs/common'
import { config } from '../config'
import { PrismaService } from '../core/prisma.service'
import { AuditLogger } from '../core/audit.service'
import { NotificationService } from '../core/notification.service'
import { can } from '../core/gate'
import { Auth } from '../core/guards'
import { abort, abortIf, abortUnless, notFound } from '../core/http-errors'
import { dateLabel, dateOnly, dateString, iso, now, todayString } from '../core/dates'
import { exists, filled, isIntegerLike, toBool, toInt, validate } from '../core/validator'
import { shortMeta } from '../core/pagination'
import { StorageService, sendDownload } from '../core/storage.service'
import { Morph, TaskPriority, TaskStatus } from '../enums'
import { alive, and, overdue, taskAttachments } from '../services/scopes'
import { UploadedFileInterceptor, uploadRules } from './uploads'
import { Delete, Get, Post, Put, RequestArg, ResponseArg, findOrFail } from './routes'

const TASK_INCLUDE = {
  assignee: { select: { id: true, name: true } },
  meeting: { select: { id: true, code: true, title: true, deleted_at: true } },
  decision: { select: { id: true, title: true, deleted_at: true } },
}

/**
 * Tugas tindak lanjut. Admin mengelola penuh; penanggung jawab hanya memperbarui
 * status, progres, dan bukti penyelesaian tugasnya sendiri.
 */
@Controller('api/v1')
@Dependencies(PrismaService, AuditLogger, NotificationService, StorageService)
export class FollowUpController {
  constructor(prisma, audit, notifications, storage) {
    this.prisma = prisma
    this.audit = audit
    this.notifications = notifications
    this.storage = storage
  }

  get db() {
    return this.prisma.db
  }

  ref(task) {
    return { type: Morph.FollowUpTask, id: task.id }
  }

  @Get('follow-ups')
  @Auth()
  @Bind(RequestArg())
  async index(req) {
    const q = req.query
    await validate(q, {
      status: ['nullable', `in:${TaskStatus.values.join(',')}`],
      overdue: ['nullable', 'boolean'],
      mine: ['nullable', 'boolean'],
      meeting_id: ['nullable', 'integer'],
      assignee_id: ['nullable', 'integer'],
      priority: ['nullable', `in:${TaskPriority.values.join(',')}`],
      q: ['nullable', 'string', 'max:100'],
      per_page: ['nullable', 'integer', 'min:5', 'max:100'],
    })
    const user = req.user
    const seeAll = can(user, 'followups.view_all') && !toBool(q.mine)
    const base = and(alive, seeAll ? {} : { assignee_id: user.id }, filled(q.meeting_id) ? { meeting_id: toInt(q.meeting_id) } : {})
    const where = and(
      base,
      filled(q.status) ? { status: q.status } : {},
      toBool(q.overdue) ? overdue() : {},
      filled(q.assignee_id) && seeAll ? { assignee_id: toInt(q.assignee_id) } : {},
      filled(q.priority) ? { priority: q.priority } : {},
      filled(q.q) ? { title: { contains: q.q } } : {},
    )

    // Urutan: tugas terbuka dulu (CASE WHEN status IN ('done','cancelled')), lalu tenggat terdekat.
    const perPage = toInt(q.per_page, 15)
    const page = Math.max(1, toInt(q.page, 1))
    const [openCount, total] = await Promise.all([
      this.db.followUpTask.count({ where: and(where, { status: { notIn: ['done', 'cancelled'] } }) }),
      this.db.followUpTask.count({ where }),
    ])
    const order = [{ due_date: 'asc' }, { id: 'asc' }]
    const skip = (page - 1) * perPage
    const openPart = skip < openCount
      ? await this.db.followUpTask.findMany({ where: and(where, { status: { notIn: ['done', 'cancelled'] } }), include: TASK_INCLUDE, orderBy: order, skip, take: perPage })
      : []
    const closedSkip = Math.max(0, skip - openCount)
    const closedTake = perPage - openPart.length
    const closedPart = closedTake > 0
      ? await this.db.followUpTask.findMany({ where: and(where, { status: { in: ['done', 'cancelled'] } }), include: TASK_INCLUDE, orderBy: order, skip: closedSkip, take: closedTake })
      : []
    const items = [...openPart, ...closedPart]
    const lastPage = Math.max(1, Math.ceil(total / perPage))
    const from = total && items.length ? skip + 1 : null

    const [open, inProgress, done, late] = await Promise.all([
      this.db.followUpTask.count({ where: and(base, { status: 'open' }) }),
      this.db.followUpTask.count({ where: and(base, { status: 'in_progress' }) }),
      this.db.followUpTask.count({ where: and(base, { status: 'done' }) }),
      this.db.followUpTask.count({ where: and(base, overdue()) }),
    ])

    return {
      data: await Promise.all(items.map((t) => this.present(t, user))),
      meta: {
        ...shortMeta({ current_page: page, last_page: lastPage, total, from, to: from ? from + items.length - 1 : null }),
        summary: { open, in_progress: inProgress, done, overdue: late },
      },
      can_manage: can(user, 'followups.manage'),
    }
  }

  @Post('follow-ups', 201)
  @Auth()
  @Bind(RequestArg())
  async store(req) {
    abortUnless(can(req.user, 'followups.manage'), 403)
    const data = await this.validateTask(req)
    const task = await this.db.followUpTask.create({
      data: { ...this.taskData(data), created_by: req.user.id, status: 'open', progress: 0 },
      include: TASK_INCLUDE,
    })
    await this.audit.log('follow_up.created', this.ref(task), {
      new: { title: task.title, assignee_id: task.assignee_id, due_date: `${dateString(task.due_date)}T00:00:00.000000Z` },
    })
    await this.notifyAssignee(task)
    return { message: 'Tugas tindak lanjut dibuat.', data: await this.present(task, req.user) }
  }

  @Put('follow-ups/:task')
  @Auth()
  @Bind(RequestArg())
  async update(req) {
    const user = req.user
    const task = await this.findTask(req)
    const manager = can(user, 'followups.manage')
    abortUnless(manager || task.assignee_id === user.id, 403)

    const progressRules = {
      status: ['sometimes', `in:${(manager ? TaskStatus.values : ['open', 'in_progress', 'done']).join(',')}`],
      progress: ['sometimes', 'integer', 'min:0', 'max:100'],
      completion_evidence: ['nullable', 'string', 'max:5000'],
    }
    const data = manager
      ? { ...this.taskData(await this.validateTask(req, task)), ...(await validate(req.body, progressRules)) }
      : await validate(req.body, progressRules)

    if ('progress' in data) data.progress = Number(data.progress)
    const status = data.status ?? task.status
    if (status === 'done') {
      data.progress = 100
      const evidence = 'completion_evidence' in data ? data.completion_evidence : task.completion_evidence
      const hasFile = await this.db.meetingAttachment.findFirst({ where: taskAttachments(task.id), select: { id: true } })
      abortIf(!filled(evidence) && !hasFile, 422, 'Isi bukti penyelesaian atau unggah berkas bukti sebelum menandai selesai.')
      data.completed_at = task.completed_at ?? now()
    } else {
      data.completed_at = null
      if ((data.progress ?? task.progress) > 0 && status === 'open') data.status = 'in_progress'
    }

    const scalar = (t) => ({ status: t.status, progress: t.progress, assignee_id: t.assignee_id, due_date: dateString(t.due_date) })
    const saved = await this.db.followUpTask.update({ where: { id: task.id }, data, include: TASK_INCLUDE })
    await this.audit.log('follow_up.updated', this.ref(saved), { old: scalar(task), new: scalar(saved) })
    if (saved.assignee_id !== task.assignee_id) await this.notifyAssignee(saved)
    return { message: 'Tugas diperbarui.', data: await this.present(saved, user) }
  }

  @Delete('follow-ups/:task')
  @Auth()
  @Bind(RequestArg())
  async destroy(req) {
    abortUnless(can(req.user, 'followups.manage'), 403)
    const task = await this.findTask(req)
    await this.db.followUpTask.update({ where: { id: task.id }, data: { deleted_at: now() } })
    await this.audit.log('follow_up.deleted', this.ref(task), { old: { title: task.title } })
    return { message: 'Tugas dihapus.' }
  }

  @Post('follow-ups/:task/evidence', 201)
  @Auth()
  @UseInterceptors(UploadedFileInterceptor)
  @Bind(RequestArg())
  async uploadEvidence(req) {
    const user = req.user
    const task = await this.findTask(req)
    abortUnless(can(user, 'followups.manage') || task.assignee_id === user.id, 403)
    await validate({ file: req.file }, { file: uploadRules() }, { attributes: { file: 'bukti' } })
    const file = req.file
    const attachment = await this.db.meetingAttachment.create({
      data: {
        meeting_id: task.meeting_id,
        attachable_type: Morph.FollowUpTask,
        attachable_id: task.id,
        disk: 'local',
        path: await this.storage.store(file, `follow-ups/${task.id}`),
        original_name: [...file.originalname].slice(0, 255).join(''),
        mime_type: file.detectedMime ?? 'application/octet-stream',
        size: file.size,
        uploaded_by: user.id,
      },
    })
    await this.audit.log('follow_up.evidence_uploaded', this.ref(task), { new: { file: attachment.original_name } })
    return { message: 'Bukti diunggah.', data: await this.present(task, user) }
  }

  @Get('follow-ups/:task/evidence/:attachment')
  @Auth()
  @Bind(RequestArg(), ResponseArg())
  async downloadEvidence(req, res) {
    const user = req.user
    const task = await this.findTask(req)
    const attachment = await findOrFail(this.db.meetingAttachment, req.params.attachment, { where: alive })
    if (attachment.attachable_type !== Morph.FollowUpTask || attachment.attachable_id !== task.id) notFound()
    abortUnless(can(user, 'followups.view_all') || task.assignee_id === user.id, 403)
    if (!(await this.storage.exists(attachment.path))) notFound()
    await req.persistSession?.()
    sendDownload(res, await this.storage.read(attachment.path), attachment.original_name, attachment.mime_type)
  }

  /** Pilihan keputusan rapat (untuk formulir tugas). */
  @Get('meetings/:meeting/decisions')
  @Auth()
  @Bind(RequestArg())
  async decisions(req) {
    const meeting = await findOrFail(this.db.meeting, req.params.meeting, { where: alive })
    abortUnless(can(req.user, 'followups.manage'), 403)
    const rows = await this.db.meetingDecision.findMany({
      where: { meeting_id: meeting.id, deleted_at: null },
      orderBy: [{ sequence: 'asc' }, { id: 'asc' }],
      select: { id: true, sequence: true, title: true },
    })
    return { data: rows }
  }

  async validateTask(req, task = null) {
    const db = this.db
    const data = await validate(
      req.body,
      {
        meeting_id: [task ? 'sometimes' : 'required', 'integer', exists(async (v) => isIntegerLike(v) && Boolean(await db.meeting.findFirst({ where: { id: Number(v), deleted_at: null }, select: { id: true } })))],
        meeting_decision_id: ['nullable', 'integer', exists(async (v) => isIntegerLike(v) && Boolean(await db.meetingDecision.findUnique({ where: { id: Number(v) }, select: { id: true } })))],
        title: [task ? 'sometimes' : 'required', 'string', 'max:255'],
        description: ['nullable', 'string', 'max:5000'],
        assignee_id: [task ? 'sometimes' : 'required', 'integer', exists(async (v) => isIntegerLike(v) && Boolean(await db.user.findFirst({ where: { id: Number(v), is_active: true }, select: { id: true } })))],
        priority: ['sometimes', `in:${TaskPriority.values.join(',')}`],
        due_date: [task ? 'sometimes' : 'required', 'date_format:Y-m-d'],
      },
      { attributes: { meeting_id: 'rapat asal', title: 'judul tugas', assignee_id: 'penanggung jawab', due_date: 'tenggat' } },
    )
    if (filled(data.meeting_decision_id)) {
      const meetingId = Number(data.meeting_id ?? task?.meeting_id)
      const ok = await db.meetingDecision.findFirst({ where: { id: Number(data.meeting_decision_id), meeting_id: meetingId }, select: { id: true } })
      if (!ok) abort(422, 'Keputusan tidak berasal dari rapat yang dipilih.')
    }
    return data
  }

  /** Ubah input tervalidasi ke kolom tabel. */
  taskData(data) {
    const out = {}
    for (const [k, v] of Object.entries(data)) {
      if (['meeting_id', 'assignee_id'].includes(k)) out[k] = Number(v)
      else if (k === 'meeting_decision_id') out[k] = v === null ? null : Number(v)
      else if (k === 'due_date') out[k] = dateOnly(v)
      else out[k] = v
    }
    return out
  }

  async findTask(req) {
    return findOrFail(this.db.followUpTask, req.params.task, { where: alive, include: TASK_INCLUDE })
  }

  async present(t, user) {
    const attachments = await this.db.meetingAttachment.findMany({ where: taskAttachments(t.id), orderBy: { id: 'asc' } })
    const meeting = t.meeting && !t.meeting.deleted_at ? t.meeting : null
    const decision = t.decision && !t.decision.deleted_at ? t.decision : null
    return {
      id: t.id,
      title: t.title,
      description: t.description,
      meeting: meeting ? { id: meeting.id, code: meeting.code, title: meeting.title } : null,
      decision: decision ? { id: decision.id, title: decision.title } : null,
      assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.name } : null,
      priority: t.priority,
      due_date: dateString(t.due_date),
      status: t.status,
      progress: t.progress,
      completion_evidence: t.completion_evidence,
      completed_at: iso(t.completed_at),
      overdue: !TaskStatus.isClosed(t.status) && dateString(t.due_date) < todayString(config.rapatku.timezone),
      attachments: attachments.map((a) => ({ id: a.id, name: a.original_name, size: a.size })),
      can: {
        manage: can(user, 'followups.manage'),
        update_progress: can(user, 'followups.manage') || t.assignee_id === user.id,
      },
    }
  }

  async notifyAssignee(task) {
    if (!task.assignee_id) return
    await this.notifications.send([task.assignee_id], 'Tugas tindak lanjut', `${task.title} — tenggat ${dateLabel(dateString(task.due_date))}`, '/follow-ups?mine=1')
  }
}
