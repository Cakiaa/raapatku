import { DateTime } from 'luxon'
import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service'
import { dateString, fmt, now, todayString } from '../core/dates'
import { config } from '../config'
import { AttendanceStatus, MeetingStatus, MeetingType, MinuteStatus, TaskPriority, TaskStatus } from '../enums'
import { alive } from './scopes'
import { byPosition } from './attendance.service'

const round1 = (x) => Math.round(x * 10) / 10
const countBy = (items, fn) => items.filter(fn).length

/**
 * Semua angka laporan dihitung di sini (backend) dari database, dipakai bersama oleh
 * tampilan laporan dan berkas ekspor agar hasilnya identik.
 */
@Injectable()
@Dependencies(PrismaService)
export class ReportService {
  constructor(prisma) {
    this.prisma = prisma
  }

  get db() {
    return this.prisma.db
  }

  /** Periode default: awal bulan, 2 bulan lalu → akhir bulan ini (zona instansi). */
  period(from, to, category = null) {
    const tz = config.rapatku.timezone
    const today = DateTime.fromJSDate(now()).setZone(tz)
    const start = from ? DateTime.fromISO(from, { zone: tz }).startOf('day') : today.startOf('month').minus({ months: 2 })
    const end = to ? DateTime.fromISO(to, { zone: tz }).endOf('day') : today.endOf('month')
    const label = (d) => d.setLocale('id').toFormat('d MMMM yyyy')
    return {
      from: start.toUTC().toJSDate(),
      to: end.set({ millisecond: 0 }).toUTC().toJSDate(),
      category: category || null,
      label: `${label(start)} – ${label(end)}`,
      from_local: start.toFormat('yyyy-MM-dd'),
      to_local: end.toFormat('yyyy-MM-dd'),
    }
  }

  meetingsWhere(p) {
    return { ...alive, start_at: { gte: p.from, lte: p.to }, ...(p.category ? { category: p.category } : {}) }
  }

  periodMeta(p) {
    return { from: p.from_local, to: p.to_local, label: p.label }
  }

  async meetingsReport(p) {
    const tz = config.rapatku.timezone
    const categories = config.rapatku.meeting.categories
    const meetings = await this.db.meeting.findMany({
      where: this.meetingsWhere(p),
      include: { leader: { select: { id: true, name: true } }, minute: { select: { id: true, status: true, deleted_at: true } }, participants: { include: { attendance: true } } },
      orderBy: { start_at: 'asc' },
    })
    const attended = (x) => AttendanceStatus.countsAsAttended(x.attendance?.status)

    const rows = meetings.map((m) => {
      const minute = m.minute && !m.minute.deleted_at ? m.minute : null
      const required = m.participants.filter((x) => x.is_required)
      const attendedReq = countBy(required, attended)
      return {
        id: m.id,
        code: m.code,
        title: m.title,
        date: fmt(m.start_at, tz, 'yyyy-MM-dd HH:mm'),
        category: categories[m.category] ?? m.category,
        type: MeetingType.label(m.type),
        status: m.status,
        status_label: MeetingStatus.label(m.status),
        leader: m.leader?.name ?? null,
        participants: m.participants.length,
        required: required.length,
        attended: countBy(m.participants, attended),
        required_rate: ['completed', 'ongoing'].includes(m.status) && required.length ? round1((attendedReq / required.length) * 100) : null,
        minute_status: minute?.status ?? null,
        minute_status_label: minute ? MinuteStatus.label(minute.status) : 'Belum dibuat',
      }
    })

    const byMonth = {}
    for (const m of meetings) {
      const key = fmt(m.start_at, tz, 'yyyy-MM')
      byMonth[key] = (byMonth[key] ?? 0) + 1
    }

    return {
      period: this.periodMeta(p),
      total: meetings.length,
      by_status: Object.fromEntries(MeetingStatus.values.map((s) => [s, countBy(meetings, (m) => m.status === s)])),
      by_category: Object.entries(categories).map(([value, label]) => ({ value, label, total: countBy(meetings, (m) => m.category === value) })),
      by_month: byMonth,
      rows,
    }
  }

  async attendanceReport(p) {
    const where = { ...this.meetingsWhere(p), status: { in: ['completed', 'ongoing'] } }
    const meetingCount = await this.db.meeting.count({ where })
    const participants = await this.db.meetingParticipant.findMany({
      where: { meeting: { is: where } },
      include: {
        user: { select: { id: true, name: true, position: { select: { name: true, level: true } }, department: { select: { name: true } } } },
        attendance: true,
        meeting: { select: { id: true, code: true, title: true, start_at: true, timezone: true } },
      },
      orderBy: { id: 'asc' },
    })

    const statusOf = (x) => x.attendance?.status ?? 'not_checked_in'
    const isAbsent = (x) => ['absent', 'not_checked_in'].includes(statusOf(x))
    const attended = (x) => AttendanceStatus.countsAsAttended(x.attendance?.status)
    const required = participants.filter((x) => x.is_required)
    const attendedReq = countBy(required, attended)

    const groups = new Map()
    for (const x of participants) {
      if (!groups.has(x.user_id)) groups.set(x.user_id, [])
      groups.get(x.user_id).push(x)
    }
    const people = [...groups.values()]
      .map((rows) => {
        const u = rows[0].user
        const req = rows.filter((x) => x.is_required)
        const att = countBy(req, attended)
        return {
          user_id: u.id,
          name: u.name,
          position: u.position?.name ?? null,
          department: u.department?.name ?? null,
          invited: rows.length,
          required: req.length,
          present: countBy(rows, (x) => statusOf(x) === 'present'),
          late: countBy(rows, (x) => statusOf(x) === 'late'),
          excused: countBy(rows, (x) => ['excused', 'sick'].includes(x.attendance?.status)),
          absent: countBy(rows, isAbsent),
          required_rate: req.length ? round1((att / req.length) * 100) : null,
        }
      })
      // sortBy([['required_rate','asc'],['name','asc']]); di PHP 8 null <=> 0 bernilai sama.
      .sort((a, b) => {
        const ra = a.required_rate ?? 0
        const rb = b.required_rate ?? 0
        if (ra !== rb) return ra - rb
        return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
      })

    const occurrence = (x) => ({
      name: x.user.name,
      meeting: x.meeting.title,
      code: x.meeting.code,
      date: fmt(x.meeting.start_at, x.meeting.timezone, 'yyyy-MM-dd'),
      is_required: x.is_required,
      checked_in_at: x.attendance?.checked_in_at ? fmt(x.attendance.checked_in_at, x.meeting.timezone, 'HH:mm') : null,
    })

    return {
      period: this.periodMeta(p),
      meetings: meetingCount,
      required_total: required.length,
      required_attended: attendedReq,
      required_rate: required.length ? round1((attendedReq / required.length) * 100) : null,
      by_status: Object.fromEntries(AttendanceStatus.values.map((s) => [s, countBy(participants, (x) => statusOf(x) === s)])),
      people,
      by_position: byPosition(participants),
      absent: participants.filter((x) => isAbsent(x) && x.is_required).map(occurrence),
      late: participants.filter((x) => statusOf(x) === 'late').map(occurrence),
    }
  }

  async followUpsReport(p) {
    const inPeriod = { meeting: { is: this.meetingsWhere(p) } }
    const tasks = await this.db.followUpTask.findMany({
      where: { ...alive, ...inPeriod },
      include: {
        assignee: { select: { id: true, name: true } },
        meeting: { select: { id: true, code: true, title: true } },
        decision: { select: { id: true, title: true, deleted_at: true } },
      },
      orderBy: [{ due_date: 'asc' }, { id: 'asc' }],
    })
    const today = todayString()
    const isOverdue = (t) => !TaskStatus.isClosed(t.status) && dateString(t.due_date) < today

    const row = (t) => ({
      id: t.id,
      title: t.title,
      meeting: t.meeting?.title ?? null,
      code: t.meeting?.code ?? null,
      decision: t.decision && !t.decision.deleted_at ? t.decision.title : null,
      assignee: t.assignee?.name ?? null,
      priority: TaskPriority.label(t.priority),
      due_date: dateString(t.due_date),
      status: t.status,
      status_label: TaskStatus.label(t.status),
      progress: t.progress,
      overdue: isOverdue(t),
    })

    const completed = await this.db.meeting.findMany({
      where: { ...this.meetingsWhere(p), status: 'completed' },
      include: { minute: { select: { id: true, status: true, deleted_at: true } } },
      orderBy: { id: 'asc' },
    })
    const unapproved = completed
      .map((m) => ({ ...m, minute: m.minute && !m.minute.deleted_at ? m.minute : null }))
      .filter((m) => !m.minute || m.minute.status !== 'published')

    return {
      period: this.periodMeta(p),
      total: tasks.length,
      by_status: Object.fromEntries(TaskStatus.values.map((s) => [s, countBy(tasks, (t) => t.status === s)])),
      overdue: countBy(tasks, isOverdue),
      decisions: await this.db.meetingDecision.count({
        where: { ...alive, ...inPeriod, minute: { is: { deleted_at: null, status: 'published' } } },
      }),
      open_rows: tasks.filter((t) => !TaskStatus.isClosed(t.status)).map(row),
      rows: tasks.map(row),
      unapproved_minutes: unapproved.map((m) => ({
        meeting_id: m.id,
        code: m.code,
        title: m.title,
        status: m.minute?.status ?? null,
        status_label: m.minute ? MinuteStatus.label(m.minute.status) : 'Belum dibuat',
      })),
    }
  }

  /** { nilai: jumlah } dari GROUP BY satu kolom. */
  async groupCount(model, column, where) {
    const rows = await this.db[model].groupBy({ by: [column], where, _count: { _all: true } })
    return Object.fromEntries(rows.map((r) => [r[column], r._count._all]))
  }
}
