import { DateTime } from 'luxon'
import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service'
import { dateString, fmt, iso, now } from '../core/dates'
import { config } from '../config'
import { can } from '../core/gate'
import { alive, involving, overdue } from './scopes'
import { ReportService } from './report.service'

/**
 * Semua angka dashboard dihitung di backend agar konsisten dengan laporan.
 * "Hari ini" mengikuti zona waktu instansi (RAPATKU_TIMEZONE), data disimpan UTC.
 */
@Injectable()
@Dependencies(PrismaService, ReportService)
export class DashboardService {
  constructor(prisma, reports) {
    this.prisma = prisma
    this.reports = reports
  }

  async build(user) {
    const db = this.prisma.db
    const tz = config.rapatku.timezone
    const at = now()
    const local = DateTime.fromJSDate(at).setZone(tz)
    const todayStart = local.startOf('day').toUTC().toJSDate()
    const todayEnd = local.endOf('day').set({ millisecond: 0 }).toUTC().toJSDate()

    // Admin melihat semua rapat; pimpinan hanya rapat yang melibatkan dirinya.
    const scoped = can(user, 'meetings.view_all') ? { ...alive } : { ...alive, ...involving(user.id) }
    const active = { ...scoped, status: { not: 'cancelled' } }
    // Relasi ke rapat ter-scope dipakai sebagai subquery (bukan daftar id) — ringan untuk riwayat panjang.
    const inScope = { meeting: { is: scoped } }

    const todayMeetings = { ...active, start_at: { gte: todayStart, lte: todayEnd } }
    // Ketiga angka kehadiran hari ini dihitung atas peserta WAJIB agar saling konsisten.
    const requiredToday = { is_required: true, meeting: { is: todayMeetings } }

    const [total, todayCount, upcomingCount, completed, requiredCount, attendedToday, resolvedToday, pendingMinutes, overdueCount] =
      await Promise.all([
        db.meeting.count({ where: scoped }),
        db.meeting.count({ where: todayMeetings }),
        db.meeting.count({ where: { ...active, start_at: { gt: todayEnd } } }),
        db.meeting.count({ where: { ...scoped, status: 'completed' } }),
        db.meetingParticipant.count({ where: requiredToday }),
        db.meetingAttendance.count({ where: { participant: { is: requiredToday }, status: { in: ['present', 'late'] } } }),
        db.meetingAttendance.count({ where: { participant: { is: requiredToday }, status: { not: 'not_checked_in' } } }),
        db.meetingMinute.count({ where: { ...alive, ...inScope, status: 'pending_approval' } }),
        db.followUpTask.count({ where: { ...alive, ...inScope, ...overdue() } }),
      ])

    const upcoming = await db.meeting.findMany({
      where: { ...active, end_at: { gte: at } },
      orderBy: { start_at: 'asc' },
      take: 5,
    })
    const calendar = await db.meeting.findMany({
      where: {
        ...active,
        start_at: {
          gte: local.minus({ months: 1 }).startOf('month').toUTC().toJSDate(),
          lte: local.plus({ months: 2 }).endOf('month').set({ millisecond: 0 }).toUTC().toJSDate(),
        },
      },
      select: { id: true, title: true, start_at: true, end_at: true, status: true, type: true },
      orderBy: { id: 'asc' },
    })
    const pending = await db.meetingMinute.findMany({
      where: { ...alive, ...inScope, status: 'pending_approval' },
      include: { meeting: { select: { id: true, code: true, title: true } } },
      orderBy: { submitted_at: 'desc' },
      take: 5,
    })
    const overdueTasks = await db.followUpTask.findMany({
      where: { ...alive, ...inScope, ...overdue() },
      include: { assignee: { select: { name: true } }, meeting: { select: { title: true } } },
      orderBy: { due_date: 'asc' },
      take: 5,
    })
    const last30 = { meeting: { is: { ...scoped, start_at: { gte: new Date(at.getTime() - 30 * 86_400_000) } } } }

    return {
      generated_at: iso(at),
      timezone: tz,
      stats: {
        total_meetings: total,
        today_meetings: todayCount,
        upcoming_meetings: upcomingCount,
        completed_meetings: completed,
        required_participants_today: requiredCount,
        attended_today: attendedToday,
        not_checked_in_today: Math.max(0, requiredCount - resolvedToday),
        minutes_pending_approval: pendingMinutes,
        overdue_follow_ups: overdueCount,
      },
      upcoming: upcoming.map((m) => ({
        id: m.id,
        code: m.code,
        title: m.title,
        start_at: iso(m.start_at),
        end_at: iso(m.end_at),
        timezone: m.timezone,
        type: m.type,
        status: m.status,
        location: m.room || m.location,
      })),
      calendar: calendar.map((m) => ({ id: m.id, title: m.title, start: iso(m.start_at), end: iso(m.end_at), status: m.status, type: m.type })),
      meeting_trend: await this.trend(scoped, tz, at),
      attendance_last_30_days: await this.reports.groupCount('meetingAttendance', 'status', last30),
      pending_minutes: pending.map((m) => ({
        id: m.id,
        meeting_id: m.meeting_id,
        meeting_title: m.meeting?.title ?? null,
        meeting_code: m.meeting?.code ?? null,
        submitted_at: iso(m.submitted_at),
      })),
      overdue_tasks: overdueTasks.map((t) => ({
        id: t.id,
        title: t.title,
        due_date: dateString(t.due_date),
        priority: t.priority,
        assignee: t.assignee?.name ?? null,
        meeting_title: t.meeting?.title ?? null,
      })),
    }
  }

  /** Jumlah rapat per bulan, 6 bulan terakhir (termasuk bulan berjalan). */
  async trend(scoped, tz, at) {
    const start = DateTime.fromJSDate(at).setZone(tz).startOf('month').minus({ months: 5 })
    const rows = await this.prisma.db.meeting.findMany({
      where: { ...scoped, start_at: { gte: start.toUTC().toJSDate() } },
      select: { start_at: true, status: true },
    })
    return Array.from({ length: 6 }, (_, i) => {
      const month = start.plus({ months: i }).toFormat('yyyy-MM')
      const items = rows.filter((r) => fmt(r.start_at, tz, 'yyyy-MM') === month)
      return {
        month,
        total: items.length,
        completed: items.filter((r) => r.status === 'completed').length,
        cancelled: items.filter((r) => r.status === 'cancelled').length,
      }
    })
  }
}
