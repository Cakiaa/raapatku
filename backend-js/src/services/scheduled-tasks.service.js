import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service'
import { NotificationService } from '../core/notification.service'
import { addDays, addHours, now } from '../core/dates'
import { alive, overdue } from './scopes'
import { localLabel } from './meeting-labels'
import { MeetingService } from './meeting.service'
import { ArchiveService } from './archive.service'
import { MinuteApiService } from './minute-api.service'

/** Tugas terjadwal (padanan app/Console/Commands). */
@Injectable()
@Dependencies(PrismaService, NotificationService, MeetingService, ArchiveService, MinuteApiService)
export class ScheduledTasks {
  constructor(prisma, notifications, meetings, archive, api) {
    this.prisma = prisma
    this.notifications = notifications
    this.meetings = meetings
    this.archive = archive
    this.api = api
  }

  /** rapatku:sync-meeting-statuses — terjadwal → berlangsung → selesai, dan tutup absensi. */
  async syncMeetingStatuses() {
    const r = await this.meetings.syncStatuses()
    return `Dimulai: ${r.started}, selesai: ${r.finished}, absensi ditutup: ${r.closed}`
  }

  /**
   * rapatku:send-reminders — pengingat H-1 (±24 jam) dan 1 jam sebelum rapat. Setiap peserta hanya
   * menerima satu pengingat per jenis (ditandai reminded_*_at). Pengingat berupa notifikasi aplikasi
   * (untuk pengguna yang dapat login); anggota lain diingatkan Admin lewat tombol "Salin pengingat".
   */
  async sendReminders() {
    const at = now()
    const sent = { day: 0, hour: 0 }
    const base = (marker, startRange) => ({
      [marker]: null,
      confirmation_status: { not: 'not_attending' },
      meeting: { is: { ...alive, status: 'scheduled', start_at: startRange } },
    })
    const runs = [
      // H-1: mulai dalam 2–24 jam ke depan.
      ['day', 'reminded_day_before_at', { gte: addHours(at, 2), lte: addDays(at, 1) }, 'Pengingat rapat besok'],
      // 1 jam: mulai dalam 0–60 menit.
      ['hour', 'reminded_hour_before_at', { gte: at, lte: addHours(at, 1) }, 'Rapat dimulai dalam 1 jam'],
    ]
    for (const [key, marker, range, title] of runs) {
      let cursor = 0
      for (;;) {
        const batch = await this.prisma.db.meetingParticipant.findMany({
          where: { ...base(marker, range), id: { gt: cursor } },
          include: { meeting: true },
          orderBy: { id: 'asc' },
          take: 200,
        })
        if (!batch.length) break
        for (const p of batch) {
          await this.notifications.send([p.user_id], title, `${p.meeting.title} — ${localLabel(p.meeting)}`, `/meetings/${p.meeting_id}`)
          await this.prisma.db.meetingParticipant.update({ where: { id: p.id }, data: { [marker]: now() } })
          sent[key]++
          cursor = p.id
        }
      }
    }
    return `Pengingat H-1: ${sent.day}, 1 jam: ${sent.hour}`
  }

  /** rapatku:notify-overdue-tasks — beri tahu penanggung jawab tugas yang melewati tenggat. */
  async notifyOverdueTasks() {
    const tasks = await this.prisma.db.followUpTask.findMany({
      where: { ...alive, ...overdue() },
      include: { meeting: { select: { title: true } } },
      orderBy: { id: 'asc' },
    })
    const grouped = new Map()
    for (const t of tasks) {
      if (!grouped.has(t.assignee_id)) grouped.set(t.assignee_id, [])
      grouped.get(t.assignee_id).push(t)
    }
    for (const [assigneeId, list] of grouped) {
      const body = list.length === 1 ? `${list[0].title} (${list[0].meeting?.title ?? ''})` : `${list.length} tugas tindak lanjut melewati tenggat.`
      await this.notifications.send([assigneeId], 'Tugas melewati tenggat', body, '/follow-ups?mine=1&overdue=1')
    }
    return `Diberi tahu: ${grouped.size} penanggung jawab.`
  }

  /** rapatku:archive-minutes — coba ulang salinan notulensi terbit ke database arsip sekolah. */
  async archiveMinutes() {
    return this.archive.pushPending()
  }

  /** rapatku:send-minutes-api — coba ulang kiriman berkas notulensi terbit ke API arsip. */
  async sendMinutesToApi() {
    return this.api.pushPending()
  }
}
