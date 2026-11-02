import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService, isUniqueViolation } from '../core/prisma.service'
import { AuditLogger } from '../core/audit.service'
import { NotificationService } from '../core/notification.service'
import { httpException } from '../core/http-errors'
import { fmt, iso, now } from '../core/dates'
import { AttendanceStatus, MeetingStatus, Morph } from '../enums'
import { localLabel } from './meeting-labels'
import { alive } from './scopes'

const MEETING_REF = (m) => ({ type: Morph.Meeting, id: m.id })

/** Nilai kolom untuk audit: Date → DATE_ATOM (nilai lama) / 'Y-m-d H:i:s' (nilai baru, seperti atribut mentah Eloquent). */
const scalarOld = (values) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v instanceof Date ? iso(v) : v]))
const scalarNew = (values) =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v instanceof Date ? fmt(v, 'utc', 'yyyy-MM-dd HH:mm:ss') : v]))
const same = (a, b) => (a instanceof Date || b instanceof Date ? a?.getTime?.() === b?.getTime?.() : a === b)

@Injectable()
@Dependencies(PrismaService, AuditLogger, NotificationService)
export class MeetingService {
  constructor(prisma, audit, notifications) {
    this.prisma = prisma
    this.audit = audit
    this.notifications = notifications
  }

  get db() {
    return this.prisma.db
  }

  /** @param data hasil meetingData() dari validasi formulir */
  async create(data, required, optional, publish, actor) {
    return this.retryOnCodeCollision(() =>
      this.prisma.transaction(async () => {
        const meeting = await this.db.meeting.create({
          data: {
            ...data,
            code: await this.nextCode(data.start_at, data.timezone),
            status: publish ? 'scheduled' : 'draft',
            created_by: actor.id,
            updated_by: actor.id,
          },
        })
        const changes = await this.syncParticipants(meeting, required, optional)
        await this.audit.log('meeting.created', MEETING_REF(meeting), {
          new: { code: meeting.code, title: meeting.title, status: meeting.status, participants_added: changes.added.length },
        })
        if (publish) await this.notifyInvited(meeting, changes.added)
        return meeting
      }),
    )
  }

  async update(meeting, data, required, optional, publish, actor) {
    return this.prisma.transaction(async () => {
      const attrs = { ...data, updated_by: actor.id }
      const dirty = Object.keys(attrs).filter((k) => !same(meeting[k], attrs[k]))
      const old = Object.fromEntries(dirty.map((k) => [k, meeting[k]]))
      const rescheduled = dirty.includes('start_at') || dirty.includes('end_at')
      const wasDraft = meeting.status === 'draft'
      const status = publish && meeting.status === 'draft' ? 'scheduled' : meeting.status

      const saved = await this.db.meeting.update({ where: { id: meeting.id }, data: { ...attrs, status } })

      let changes = { added: [], removed: [], updated: [] }
      if (required !== null && optional !== null) changes = await this.syncParticipants(saved, required, optional)

      await this.audit.log('meeting.updated', MEETING_REF(saved), {
        old: scalarOld(old),
        new: {
          ...scalarNew(Object.fromEntries(dirty.map((k) => [k, saved[k]]))),
          participants: { added: changes.added.length, removed: changes.removed.length, updated: changes.updated.length },
        },
      })

      if (saved.status !== 'draft') {
        // Peserta baru: undangan baru. Peserta lama: pemberitahuan perubahan jadwal.
        const all = await this.participantUserIds(saved.id)
        await this.notifyInvited(saved, wasDraft ? all : changes.added)
        if (rescheduled && !wasDraft) {
          await this.notifications.send(
            all.filter((id) => !changes.added.includes(id)),
            'Jadwal rapat berubah',
            `${saved.title} — ${localLabel(saved)}`,
            `/meetings/${saved.id}`,
          )
        }
      }
      return this.db.meeting.findUnique({ where: { id: saved.id } })
    })
  }

  /**
   * Sinkron daftar peserta. Pimpinan, moderator, dan notulis otomatis menjadi peserta wajib.
   * Peserta baru mendapat undangan (token) dan baris absensi "belum check-in".
   */
  async syncParticipants(meeting, requiredIds, optionalIds) {
    const desired = new Map()
    for (const id of optionalIds) desired.set(Number(id), { is_required: false, meeting_role: 'peserta' })
    for (const id of requiredIds) desired.set(Number(id), { is_required: true, meeting_role: 'peserta' })
    for (const [userId, role] of [
      [meeting.minute_taker_id, 'notulis'],
      [meeting.moderator_id, 'moderator'],
      [meeting.leader_id, 'pimpinan'],
    ]) {
      if (userId) desired.set(Number(userId), { is_required: true, meeting_role: role })
    }

    const rows = await this.db.meetingParticipant.findMany({
      where: { meeting_id: meeting.id },
      include: { attendance: true, user: { select: { name: true } } },
      orderBy: { id: 'asc' },
    })
    const existing = new Map(rows.map((p) => [p.user_id, p]))
    const added = []
    const removed = []
    const updated = []

    for (const [userId, participant] of existing) {
      if (desired.has(userId)) continue
      if (participant.attendance && AttendanceStatus.countsAsAttended(participant.attendance.status)) {
        throw httpException(409, `Peserta ${participant.user?.name ?? ''} sudah check-in dan tidak dapat dihapus.`)
      }
      await this.db.meetingParticipant.delete({ where: { id: participant.id } })
      removed.push(userId)
    }

    for (const [userId, attrs] of desired) {
      const participant = existing.get(userId)
      if (participant) {
        if (participant.is_required !== attrs.is_required || participant.meeting_role !== attrs.meeting_role) {
          await this.db.meetingParticipant.update({ where: { id: participant.id }, data: attrs })
          updated.push(userId)
        }
        continue
      }
      const created = await this.db.meetingParticipant.create({ data: { meeting_id: meeting.id, user_id: userId, ...attrs } })
      await this.db.meetingAttendance.create({
        data: { meeting_id: meeting.id, meeting_participant_id: created.id, user_id: userId, status: 'not_checked_in' },
      })
      added.push(userId)
    }
    return { added, removed, updated }
  }

  async cancel(meeting, reason, actor) {
    this.assertTransition(meeting, 'cancelled')
    return this.prisma.transaction(async () => {
      const old = meeting.status
      const ts = now()
      const saved = await this.db.meeting.update({
        where: { id: meeting.id },
        data: { status: 'cancelled', cancelled_at: ts, cancel_reason: reason, updated_by: actor.id },
      })
      await this.audit.log('meeting.cancelled', MEETING_REF(saved), { old: { status: old }, new: { status: 'cancelled', reason } })

      if (old !== 'draft') {
        await this.notifications.send(
          await this.participantUserIds(meeting.id),
          'Rapat dibatalkan',
          `${saved.title} (${localLabel(saved)}). Alasan: ${reason}`,
          `/meetings/${saved.id}`,
        )
      }
      return saved
    })
  }

  async transition(meeting, to, actor) {
    this.assertTransition(meeting, to)
    if (to === 'scheduled' && (await this.db.meetingParticipant.count({ where: { meeting_id: meeting.id } })) === 0) {
      throw httpException(422, 'Pilih peserta terlebih dahulu sebelum menjadwalkan rapat.')
    }
    const old = meeting.status
    const saved = await this.db.meeting.update({ where: { id: meeting.id }, data: { status: to, updated_by: actor.id } })
    await this.audit.log('meeting.status_changed', MEETING_REF(saved), { old: { status: old }, new: { status: to } })
    if (to === 'scheduled' && old === 'draft') await this.notifyInvited(saved, await this.participantUserIds(saved.id))
    if (to === 'completed') await this.closeAttendance(saved)
    return saved
  }

  async delete(meeting) {
    await this.prisma.transaction(async () => {
      await this.audit.log('meeting.deleted', MEETING_REF(meeting), { old: { code: meeting.code, title: meeting.title } })
      await this.db.meetingInvitation.updateMany({ where: { meeting_id: meeting.id }, data: { revoked_at: now() } })
      await this.db.meeting.update({ where: { id: meeting.id }, data: { deleted_at: now() } })
    })
  }

  /** Rapat lain yang waktunya beririsan dan memakai ruangan / peserta / pimpinan yang sama. */
  async conflicts(start, end, room, location, userIds, excludeId = null) {
    const ids = [...new Set((userIds ?? []).map(Number).filter(Boolean))]
    const candidates = await this.db.meeting.findMany({
      where: {
        ...alive,
        status: { not: 'cancelled' },
        ...(excludeId ? { id: { not: Number(excludeId) } } : {}),
        start_at: { lt: end },
        end_at: { gt: start },
      },
      include: {
        participants: { where: { user_id: { in: ids.length ? ids : [0] } }, include: { user: { select: { id: true, name: true } } }, orderBy: { id: 'asc' } },
      },
      orderBy: { id: 'asc' },
    })
    const norm = (s) => (s ? String(s).trim().toLowerCase() : null)

    return candidates
      .map((m) => {
        const reasons = []
        if (room && norm(m.room) === norm(room) && norm(m.location) === norm(location)) reasons.push(`Ruangan ${m.room} sudah dipakai`)
        const names = m.participants.map((p) => p.user?.name).filter(Boolean)
        if (names.length) {
          const list = names.slice(0, 3).join(', ') + (names.length > 3 ? ` dan ${names.length - 3} lainnya` : '')
          reasons.push(`Peserta bentrok: ${list}`)
        }
        return reasons.length ? { id: m.id, code: m.code, title: m.title, start_at: iso(m.start_at), end_at: iso(m.end_at), reasons } : null
      })
      .filter(Boolean)
  }

  /** Dipanggil scheduler setiap menit. */
  async syncStatuses(at = now()) {
    const db = this.db
    const started = await db.meeting.findMany({ where: { ...alive, status: 'scheduled', start_at: { lte: at }, end_at: { gt: at } } })
    for (const m of started) {
      await db.meeting.update({ where: { id: m.id }, data: { status: 'ongoing' } })
      await this.audit.log('meeting.status_changed', MEETING_REF(m), { old: { status: 'scheduled' }, new: { status: 'ongoing', by: 'scheduler' }, userId: null })
    }

    const finished = await db.meeting.findMany({ where: { ...alive, status: { in: ['scheduled', 'ongoing'] }, end_at: { lte: at } } })
    for (const m of finished) {
      await db.meeting.update({ where: { id: m.id }, data: { status: 'completed' } })
      await this.audit.log('meeting.status_changed', MEETING_REF(m), { old: { status: m.status }, new: { status: 'completed', by: 'scheduler' }, userId: null })
    }

    // Tutup absensi rapat selesai yang jendela absensinya sudah lewat.
    const candidates = await db.meeting.findMany({
      where: { ...alive, status: 'completed', attendances: { some: { status: 'not_checked_in' } } },
    })
    const toClose = candidates.filter((m) => (m.attendance_close_at ?? m.end_at) <= at)
    for (const m of toClose) await this.closeAttendance(m)

    return { started: started.length, finished: finished.length, closed: toClose.length }
  }

  /** Peserta yang belum check-in saat absensi ditutup dicatat "tidak hadir". */
  async closeAttendance(meeting) {
    if ((meeting.attendance_close_at ?? meeting.end_at) > now()) return 0
    const { count } = await this.db.meetingAttendance.updateMany({
      where: { meeting_id: meeting.id, status: 'not_checked_in' },
      data: { status: 'absent' },
    })
    return count
  }

  async nextCode(startUtc, tz) {
    const prefix = `RPT-${fmt(startUtc, tz, 'yyyyMM')}-`
    const last = await this.db.meeting.findFirst({ where: { code: { startsWith: prefix } }, orderBy: { code: 'desc' }, select: { code: true } })
    const seq = last ? Number.parseInt(last.code.slice(prefix.length), 10) + 1 : 1
    return `${prefix}${String(seq).padStart(4, '0')}`
  }

  async participantUserIds(meetingId) {
    const rows = await this.db.meetingParticipant.findMany({ where: { meeting_id: meetingId }, select: { user_id: true }, orderBy: { id: 'asc' } })
    return rows.map((r) => r.user_id)
  }

  async notifyInvited(meeting, userIds) {
    await this.notifications.send(userIds, 'Undangan rapat', `${meeting.title} — ${localLabel(meeting)}`, `/meetings/${meeting.id}`)
  }

  assertTransition(meeting, to) {
    if (!MeetingStatus.canTransitionTo(meeting.status, to)) {
      throw httpException(
        409,
        `Rapat berstatus "${MeetingStatus.label(meeting.status)}" tidak dapat diubah menjadi "${MeetingStatus.label(to)}".`,
      )
    }
  }

  /** Dua Admin menyimpan rapat bersamaan bisa mendapat nomor urut sama; ulangi dengan nomor berikutnya. */
  async retryOnCodeCollision(fn, attempts = 3) {
    for (;;) {
      try {
        return await fn()
      } catch (error) {
        const codeCollision = isUniqueViolation(error, 'meetings_code_unique') || isUniqueViolation(error, '"code"')
        if (--attempts > 0 && codeCollision) continue
        throw error
      }
    }
  }
}
