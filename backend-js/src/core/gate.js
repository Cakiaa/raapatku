import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService } from './prisma.service'
import { MeetingStatus } from '../enums'
import { forbidden } from './http-errors'
import { config } from '../config'

/**
 * Otorisasi (padanan Gate + MeetingPolicy).
 * - Ability berformat "modul.aksi" = permission (Gate::before).
 * - Ability tanpa titik diteruskan ke policy rapat dengan argumen meeting.
 * Peran di frontend hanya untuk tampilan; semua keputusan ada di sini.
 */
@Injectable()
@Dependencies(PrismaService)
export class Gate {
  constructor(prisma) {
    this.prisma = prisma
  }

  /** Rapat yang melibatkan user: pimpinan, moderator, notulis, atau peserta. */
  async involves(meeting, user) {
    if ([meeting.leader_id, meeting.moderator_id, meeting.minute_taker_id].includes(user.id)) return true
    // Detail rapat sudah memuat peserta; policy dipanggil berkali-kali per response, jadi hindari query ulang.
    if (Array.isArray(meeting.participants)) return meeting.participants.some((p) => p.user_id === user.id)
    const found = await this.prisma.db.meetingParticipant.findFirst({ where: { meeting_id: meeting.id, user_id: user.id }, select: { id: true } })
    return Boolean(found)
  }

  async allows(user, ability, meeting) {
    if (!user) return false
    if (ability.includes('.')) return hasPermission(user, ability)
    const policy = policies[ability]
    if (!policy) throw new Error(`Policy tidak dikenal: ${ability}`)
    return policy.call(this, user, meeting)
  }

  async authorize(user, ability, meeting) {
    if (!(await this.allows(user, ability, meeting))) forbidden()
  }
}

export const hasPermission = (user, permission) => Boolean(user?.permissions?.has(permission))
export const can = hasPermission

const policies = {
  async viewAny(user) {
    return can(user, 'meetings.view_all') || can(user, 'meetings.view_assigned')
  },

  async view(user, meeting) {
    if (can(user, 'meetings.view_all')) return true
    return can(user, 'meetings.view_assigned') && (await this.involves(meeting, user))
  },

  /** Hanya Admin. Pimpinan/Notulis/Peserta tidak memiliki izin meetings.create. */
  async create(user) {
    return can(user, 'meetings.create')
  },

  async update(user, meeting) {
    return can(user, 'meetings.update') && !MeetingStatus.isFinal(meeting.status)
  },

  async cancel(user, meeting) {
    return can(user, 'meetings.cancel') && !MeetingStatus.isFinal(meeting.status)
  },

  async delete(user, meeting) {
    return can(user, 'meetings.delete') && meeting.status === 'draft'
  },

  async manageParticipants(user, meeting) {
    return can(user, 'participants.manage') && !MeetingStatus.isFinal(meeting.status)
  },

  async sendInvitations(user, meeting) {
    return can(user, 'invitations.send') && !MeetingStatus.isFinal(meeting.status)
  },

  async viewAttendance(user, meeting) {
    if (!can(user, 'attendance.view')) return false
    return can(user, 'meetings.view_all') || (await this.involves(meeting, user))
  },

  async correctAttendance(user, meeting) {
    return can(user, 'attendance.correct') && meeting.status !== 'cancelled'
  },

  /** Notulensi semua status: Admin, atau pimpinan/notulis rapat ini. Peserta hanya yang terbit. */
  async viewMinutes(user, meeting) {
    if (can(user, 'meetings.view_all') && can(user, 'minutes.view')) return true
    if (can(user, 'minutes.view') && [meeting.leader_id, meeting.minute_taker_id].includes(user.id)) return true
    return can(user, 'minutes.read_published') && (await this.involves(meeting, user))
  },

  async writeMinutes(user, meeting) {
    if (!can(user, 'minutes.write') || meeting.status === 'cancelled') return false
    return can(user, 'meetings.view_all') || user.id === meeting.minute_taker_id
  },
}

/**
 * Menyetujui / meminta revisi notulensi: pimpinan rapat tersebut. Dalam mode "hanya Admin yang login"
 * pimpinan tidak dapat masuk, sehingga Admin (pemegang izin terbit) menyetujui atas nama pimpinan.
 */
export const canApproveMinute = (user, meeting) =>
  (can(user, 'minutes.approve') && user.id === meeting.leader_id) ||
  (Boolean(config.rapatku.admin_only_login) && can(user, 'minutes.publish'))

