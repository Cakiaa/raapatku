import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService, json } from '../core/prisma.service'
import { AuditLogger } from '../core/audit.service'
import { NotificationService } from '../core/notification.service'
import { httpException } from '../core/http-errors'
import { dateLabel, dateOnly, dayMonthYearTime, iso, longDate, now } from '../core/dates'
import { config } from '../config'
import { AttendanceStatus, MinuteStatus, Morph, TaskPriority } from '../enums'
import { locationLabel, timeRange } from './meeting-labels'

export const CONTENT_FIELDS = ['discussion_summary', 'issues', 'proposals', 'conclusion', 'attendance_notes']
export const minuteInclude = {
  meeting: { include: { leader: { select: { id: true, name: true } }, minute_taker: { select: { id: true, name: true } } } },
  minute_taker: { select: { id: true, name: true } },
  approver: { select: { id: true, name: true } },
  decisions: { where: { deleted_at: null }, orderBy: { sequence: 'asc' } },
}

const filled = (v) => v !== null && v !== undefined && String(v).trim() !== ''

@Injectable()
@Dependencies(PrismaService, AuditLogger, NotificationService)
export class MinuteService {
  constructor(prisma, audit, notifications) {
    this.prisma = prisma
    this.audit = audit
    this.notifications = notifications
  }

  get db() {
    return this.prisma.db
  }

  ref(minute) {
    return { type: Morph.MeetingMinute, id: minute.id }
  }

  async create(meeting, template, actor) {
    const existing = await this.db.meetingMinute.findFirst({ where: { meeting_id: meeting.id, deleted_at: null }, select: { id: true } })
    if (existing) throw httpException(409, 'Notulensi untuk rapat ini sudah ada.')
    const tpl = config.rapatku.minute_templates[template] ?? config.rapatku.minute_templates.umum

    return this.prisma.transaction(async () => {
      const minute = await this.db.meetingMinute.create({
        data: {
          meeting_id: meeting.id,
          minute_taker_id: meeting.minute_taker_id ?? actor.id,
          status: 'draft',
          template,
          discussion_summary: tpl.discussion_summary ?? '',
          issues: tpl.issues ?? '',
          proposals: tpl.proposals ?? '',
          conclusion: tpl.conclusion ?? '',
          action_items: [],
          version: 1,
          updated_by: actor.id,
        },
      })
      await this.audit.log('minute.created', this.ref(minute), { new: { meeting_id: meeting.id, template } })
      return minute
    })
  }

  /**
   * Simpan draft (juga dipakai autosave). `lock` = updated_at yang dimiliki klien;
   * bila berbeda berarti ada perubahan lain → 409 agar tidak saling menimpa.
   */
  async update(minute, data, lock, actor) {
    if (!MinuteStatus.isEditable(minute.status)) {
      throw httpException(409, `Notulensi berstatus "${MinuteStatus.label(minute.status)}" tidak dapat diubah.`)
    }
    if (lock && minute.updated_at && iso(minute.updated_at) !== lock) {
      throw httpException(409, 'Notulensi baru saja diubah di perangkat atau oleh pengguna lain. Muat ulang untuk melihat versi terbaru.')
    }
    return this.prisma.transaction(async () => {
      const fill = {}
      for (const key of CONTENT_FIELDS) if (key in data) fill[key] = data[key]
      if ('action_items' in data) fill.action_items = json(data.action_items)
      if ('decisions' in data) await this.syncDecisions(minute, data.decisions, actor)
      return this.db.meetingMinute.update({ where: { id: minute.id }, data: { ...fill, updated_by: actor.id, updated_at: now() } })
    })
  }

  async submit(minute, actor) {
    this.assertTransition(minute, 'pending_approval')
    if (!filled(minute.discussion_summary) || !filled(minute.conclusion)) {
      throw httpException(422, 'Lengkapi ringkasan pembahasan dan kesimpulan sebelum mengajukan.')
    }
    return this.changeStatus(minute, 'pending_approval', actor, 'Diajukan untuk persetujuan', { submitted_at: now(), revision_note: null }, async (m) => {
      await this.notify([m.meeting.leader_id], 'Notulensi menunggu persetujuan', m.meeting.title, `/meetings/${m.meeting_id}/minutes`)
    })
  }

  async approve(minute, actor) {
    this.assertTransition(minute, 'approved')
    return this.changeStatus(minute, 'approved', actor, 'Disetujui pimpinan', { approved_by: actor.id, approved_at: now() }, async (m) => {
      await this.notify(
        [m.minute_taker_id, m.meeting.created_by].filter(Boolean),
        'Notulensi disetujui',
        `${m.meeting.title} siap diterbitkan.`,
        `/meetings/${m.meeting_id}/minutes`,
      )
    })
  }

  async requestRevision(minute, note, actor) {
    this.assertTransition(minute, 'revision_required')
    return this.changeStatus(
      minute,
      'revision_required',
      actor,
      `Revisi diminta: ${note}`,
      { revision_note: note, approved_by: null, approved_at: null },
      async (m) => {
        await this.notify([m.minute_taker_id].filter(Boolean), 'Notulensi perlu revisi', `${m.meeting.title}: ${note}`, `/meetings/${m.meeting_id}/minutes`)
      },
    )
  }

  /** Terbitkan: rencana tindak lanjut berubah menjadi tugas, peserta diberi tahu. */
  async publish(minute, actor) {
    this.assertTransition(minute, 'published')
    return this.changeStatus(minute, 'published', actor, 'Diterbitkan', { published_by: actor.id, published_at: now() }, async (m) => {
      const created = await this.createTasks(m, actor)
      const participants = await this.db.meetingParticipant.findMany({ where: { meeting_id: m.meeting_id }, select: { user_id: true }, orderBy: { id: 'asc' } })
      await this.notify(participants.map((p) => p.user_id), 'Notulensi rapat terbit', m.meeting.title, `/meetings/${m.meeting_id}/minutes`)
      const byAssignee = new Map()
      for (const t of created) byAssignee.set(t.assignee_id, (byAssignee.get(t.assignee_id) ?? 0) + 1)
      for (const [assigneeId, count] of byAssignee) {
        await this.notify([assigneeId], 'Tugas tindak lanjut baru', `${count} tugas dari ${m.meeting.title}`, '/follow-ups?mine=1')
      }
    })
  }

  /** Daftar hadir ditarik dari absensi aktual. */
  async attendanceLists(meeting) {
    const rows = await this.db.meetingParticipant.findMany({
      where: { meeting_id: meeting.id },
      include: { user: { select: { name: true, position: { select: { name: true } } } }, attendance: true },
      orderBy: [{ is_required: 'desc' }, { id: 'asc' }],
    })
    const map = (p) => {
      const status = p.attendance?.status ?? 'not_checked_in'
      return { name: p.user.name, position: p.user.position?.name ?? null, is_required: p.is_required, status, status_label: AttendanceStatus.label(status) }
    }
    const attended = (p) => AttendanceStatus.countsAsAttended(p.attendance?.status)
    return { present: rows.filter(attended).map(map), absent: rows.filter((p) => !attended(p)).map(map) }
  }

  /** Data berkas notulensi (PDF/Word): unduhan di aplikasi dan berkas yang dikirim ke API arsip. */
  async exportData(minuteId) {
    const minute = await this.db.meetingMinute.findUnique({ where: { id: minuteId }, include: minuteInclude })
    const meeting = minute.meeting
    const tz = meeting.timezone
    const items = Array.isArray(minute.action_items) ? minute.action_items : []
    const ids = [...new Set(items.map((a) => Number(a?.assignee_id)).filter(Boolean))]
    const users = ids.length ? await this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []
    const names = Object.fromEntries(users.map((u) => [u.id, u.name]))
    return {
      minute,
      meeting,
      decisions: minute.decisions,
      attendance: await this.attendanceLists(meeting),
      actionItems: items.map((a) => ({
        ...a,
        assignee_name: a.assignee_name ?? names[Number(a.assignee_id)] ?? null,
        due_label: a.due_date ? dateLabel(a.due_date) : null,
      })),
      statusLabel: MinuteStatus.label(minute.status),
      dateLabel: longDate(meeting.start_at, tz),
      timeLabel: timeRange(meeting),
      placeLabel: locationLabel(meeting),
      approvedLabel: minute.approved_at ? dayMonthYearTime(minute.approved_at, tz) : null,
      printedAt: dayMonthYearTime(now(), config.rapatku.timezone),
    }
  }

  async decisionsOf(minuteId, select) {
    return this.db.meetingDecision.findMany({ where: { meeting_minute_id: minuteId, deleted_at: null }, orderBy: { sequence: 'asc' }, ...(select ? { select } : {}) })
  }

  async syncDecisions(minute, decisions, actor) {
    const keep = []
    for (const [i, d] of (decisions ?? []).entries()) {
      const attrs = { sequence: i + 1, title: d.title, description: d.description ?? null }
      const existing = d.id
        ? await this.db.meetingDecision.findFirst({ where: { id: Number(d.id), meeting_minute_id: minute.id, deleted_at: null } })
        : null
      const decision = existing
        ? await this.db.meetingDecision.update({ where: { id: existing.id }, data: attrs })
        : await this.db.meetingDecision.create({ data: { ...attrs, meeting_id: minute.meeting_id, meeting_minute_id: minute.id, created_by: actor.id } })
      keep.push(decision.id)
    }
    await this.db.meetingDecision.updateMany({
      where: { meeting_minute_id: minute.id, deleted_at: null, id: { notIn: keep.length ? keep : [0] } },
      data: { deleted_at: now() },
    })
  }

  async createTasks(minute, actor) {
    const decisions = await this.decisionsOf(minute.id)
    const items = (Array.isArray(minute.action_items) ? minute.action_items : []).filter((a) => filled(a?.title) && filled(a?.assignee_id))
    const created = []
    for (const a of items) {
      const decision = a.decision_index !== undefined && a.decision_index !== null ? decisions[Number(a.decision_index)] : null
      created.push(
        await this.db.followUpTask.create({
          data: {
            meeting_id: minute.meeting_id,
            meeting_decision_id: decision?.id ?? null,
            title: a.title,
            description: a.description ?? null,
            assignee_id: Number(a.assignee_id),
            priority: TaskPriority.has(a.priority ?? '') ? a.priority : 'medium',
            due_date: dateOnly(a.due_date),
            status: 'open',
            progress: 0,
            created_by: actor.id,
          },
        }),
      )
    }
    return created
  }

  async changeStatus(minute, to, actor, note, extra, after) {
    return this.prisma.transaction(async () => {
      const from = minute.status
      const saved = await this.db.meetingMinute.update({
        where: { id: minute.id },
        data: { ...extra, status: to, updated_by: actor.id, version: minute.version + 1 },
        include: { meeting: true },
      })
      await this.db.meetingMinuteRevision.create({
        data: {
          meeting_minute_id: saved.id,
          version: saved.version,
          status: to,
          snapshot: await this.snapshot(saved),
          change_note: [...note].slice(0, 500).join(''),
          changed_by: actor.id,
        },
      })
      await this.audit.log('minute.status_changed', this.ref(saved), { old: { status: from }, new: { status: to, note } })
      if (after) await after(saved)
      return saved
    })
  }

  /** minute memuat relasi meeting. */
  async snapshot(minute) {
    const content = Object.fromEntries(CONTENT_FIELDS.map((k) => [k, minute[k] ?? null]))
    return {
      ...content,
      action_items: minute.action_items ?? [],
      decisions: await this.decisionsOf(minute.id, { sequence: true, title: true, description: true }),
      attendance: await this.attendanceLists(minute.meeting),
    }
  }

  assertTransition(minute, to) {
    if (!MinuteStatus.canTransitionTo(minute.status, to)) {
      throw httpException(409, `Notulensi berstatus "${MinuteStatus.label(minute.status)}" tidak dapat diubah menjadi "${MinuteStatus.label(to)}".`)
    }
  }

  async notify(userIds, title, body, url) {
    await this.notifications.send(userIds, title, body, url)
  }
}
