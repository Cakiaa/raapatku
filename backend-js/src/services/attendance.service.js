import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service'
import { AuditLogger } from '../core/audit.service'
import { httpException } from '../core/http-errors'
import { addMinutes, fmt, iso, now } from '../core/dates'
import { config } from '../config'
import { AttendanceStatus, MeetingStatus, Morph } from '../enums'

const round1 = (x) => Math.round(x * 10) / 10

/** Kanvas tanda tangan digital (koordinat path SVG). */
export const SIGNATURE_BOX = { width: 400, height: 150 }
const SIGNATURE_MAX_LENGTH = 20_000
const SIGNATURE_MIN_POINTS = 8

/**
 * Validasi & normalisasi tanda tangan digital: path SVG hanya berisi perintah M/L dengan koordinat bilangan bulat
 * di dalam kanvas 400×150 (tanpa teks bebas, aman ditampilkan sebagai <path d>). null = tidak valid / kosong.
 */
export function normalizeSignature(value) {
  if (typeof value !== 'string') return null
  const d = value.trim()
  if (!d || d.length > SIGNATURE_MAX_LENGTH || !/^(?:[ML]\d{1,3} \d{1,3})+$/.test(d) || d[0] !== 'M') return null
  const points = [...d.matchAll(/[ML](\d+) (\d+)/g)]
  if (points.length < SIGNATURE_MIN_POINTS) return null
  if (points.some(([, x, y]) => Number(x) > SIGNATURE_BOX.width || Number(y) > SIGNATURE_BOX.height)) return null
  // Bukan coretan titik: harus ada bentang minimal.
  const xs = points.map((p) => Number(p[1]))
  const ys = points.map((p) => Number(p[2]))
  if (Math.max(...xs) - Math.min(...xs) < 20 && Math.max(...ys) - Math.min(...ys) < 20) return null
  return d
}

/**
 * Konfirmasi kehadiran (niat) dan check-in (kehadiran aktual) sengaja dipisah.
 * Semua waktu check-in memakai jam server, bukan jam perangkat peserta.
 */
@Injectable()
@Dependencies(PrismaService, AuditLogger)
export class AttendanceService {
  constructor(prisma, audit) {
    this.prisma = prisma
    this.audit = audit
  }

  /** @returns {{state: string, opens_at: string, closes_at: string, server_time: string}} */
  windowState(meeting, at = now()) {
    const opens = meeting.attendance_open_at ?? addMinutes(meeting.start_at, -30)
    const closes = meeting.attendance_close_at ?? meeting.end_at
    let state = 'open'
    if (meeting.status === 'cancelled') state = 'cancelled'
    else if (meeting.status === 'draft') state = 'not_open'
    else if (at < opens) state = 'not_open'
    else if (at > closes) state = 'closed'
    return { state, opens_at: iso(opens), closes_at: iso(closes), server_time: iso(at) }
  }

  /** participant memuat relasi meeting. */
  async confirm(participant, status, note, byAdmin = false) {
    const meeting = participant.meeting
    if (MeetingStatus.isFinal(meeting.status)) {
      throw httpException(409, `Rapat sudah ${MeetingStatus.label(meeting.status).toLowerCase()}; konfirmasi tidak dapat diubah.`)
    }
    if (status === 'pending') throw httpException(422, 'Pilih status konfirmasi.')
    if (status === 'tentative' && !config.rapatku.invitation.allow_tentative) {
      throw httpException(422, 'Pilihan "belum dapat memastikan" tidak diaktifkan.')
    }
    const deadline = meeting.confirmation_deadline ?? meeting.start_at
    if (!byAdmin && now() > deadline) {
      throw httpException(422, 'Batas waktu konfirmasi sudah lewat. Hubungi Admin bila ada perubahan.')
    }
    const old = participant.confirmation_status
    const saved = await this.prisma.db.meetingParticipant.update({
      where: { id: participant.id },
      data: { confirmation_status: status, confirmed_at: now(), confirmation_note: note },
    })
    await this.audit.log('participant.confirmed', { type: Morph.MeetingParticipant, id: participant.id }, {
      old: { status: old },
      new: { status, note },
    })
    return saved
  }

  /** participant memuat relasi meeting. */
  async checkIn(participant, method, req, signature = null) {
    const meeting = participant.meeting
    const window = this.windowState(meeting)
    const tz = meeting.timezone
    if (window.state === 'cancelled') throw httpException(409, 'Rapat ini dibatalkan.')
    if (window.state === 'not_open') {
      const opens = fmt(new Date(window.opens_at), tz, 'HH:mm')
      throw httpException(422, `Absensi belum dibuka. Check-in dapat dilakukan mulai pukul ${opens}.`)
    }
    if (window.state === 'closed') throw httpException(422, 'Absensi sudah ditutup. Hubungi Admin bila Anda hadir.')

    return this.prisma.transaction(async () => {
      const db = this.prisma.db
      let attendance = await db.meetingAttendance.findUnique({ where: { meeting_participant_id: participant.id } })
      if (!attendance) {
        attendance = await db.meetingAttendance.create({
          data: { meeting_participant_id: participant.id, meeting_id: meeting.id, user_id: participant.user_id, status: 'not_checked_in' },
        })
      }
      const at = now()
      const lateAfter = addMinutes(meeting.start_at, meeting.late_tolerance_minutes)
      const status = at > lateAfter ? 'late' : 'present'

      // Update bersyarat = atomik: dua request bersamaan hanya satu yang berhasil.
      const { count } = await db.meetingAttendance.updateMany({
        where: { id: attendance.id, status: 'not_checked_in' },
        data: {
          status,
          checked_in_at: at,
          method,
          signature,
          ip_address: req?.ip ?? null,
          user_agent: String(req?.get?.('User-Agent') ?? '').slice(0, 500),
        },
      })
      if (count === 0) {
        const current = await db.meetingAttendance.findUnique({ where: { id: attendance.id } })
        if (current.checked_in_at) {
          throw httpException(409, `Anda sudah check-in pukul ${fmt(current.checked_in_at, tz, 'HH:mm')}.`)
        }
        throw httpException(409, `Kehadiran Anda sudah dicatat Admin sebagai "${AttendanceStatus.label(current.status)}".`)
      }

      const fresh = await db.meetingAttendance.findUnique({ where: { id: attendance.id } })
      await this.audit.log('attendance.checked_in', { type: Morph.MeetingAttendance, id: fresh.id }, {
        new: { status, method },
        userId: participant.user_id,
      })
      return fresh
    })
  }

  async correct(attendance, status, reason, note, admin) {
    const old = { status: attendance.status, checked_in_at: iso(attendance.checked_in_at) }
    const data = { status, corrected_by: admin.id, corrected_at: now(), correction_reason: reason, note }
    const attended = AttendanceStatus.countsAsAttended(status)
    if (attended && !attendance.checked_in_at) {
      // Dicatat Admin tanpa check-in: waktu = saat koreksi, metode = admin.
      data.checked_in_at = now()
      data.method = 'admin'
    }
    if (!attended) {
      data.checked_in_at = null
      data.method = status === 'not_checked_in' ? null : 'admin'
    }
    const saved = await this.prisma.db.meetingAttendance.update({ where: { id: attendance.id }, data })
    await this.audit.log('attendance.corrected', { type: Morph.MeetingAttendance, id: attendance.id }, {
      old,
      new: { status, reason, note },
    })
    return saved
  }

  /** Rekap per rapat. Persentase kehadiran dihitung atas peserta wajib. */
  async recap(meeting) {
    const rows = await this.prisma.db.meetingParticipant.findMany({
      where: { meeting_id: meeting.id },
      include: { attendance: true, user: { select: { position: { select: { name: true, level: true } } } } },
    })
    const statusOf = (p) => p.attendance?.status ?? 'not_checked_in'
    const required = rows.filter((p) => p.is_required)
    const counts = Object.fromEntries(AttendanceStatus.values.map((s) => [s, rows.filter((p) => statusOf(p) === s).length]))
    const requiredAttended = required.filter((p) => AttendanceStatus.countsAsAttended(p.attendance?.status)).length
    return {
      total: rows.length,
      required: required.length,
      optional: rows.length - required.length,
      by_status: counts,
      attended: counts.present + counts.late,
      required_attended: requiredAttended,
      required_attendance_rate: required.length ? round1((requiredAttended / required.length) * 100) : null,
      by_position: byPosition(rows),
    }
  }
}

/**
 * Ringkasan kehadiran per kategori (jabatan: Wakil Kepala Sekolah, Guru, Staf, Karyawan, ...).
 * rows = peserta dengan relasi attendance dan user.position. Diurutkan menurut level jabatan.
 */
export function byPosition(rows) {
  const groups = new Map()
  for (const p of rows) {
    const name = p.user?.position?.name ?? 'Tanpa kategori'
    if (!groups.has(name)) groups.set(name, { position: name, level: p.user?.position?.level ?? 9999, total: 0, attended: 0, late: 0, excused: 0, absent: 0 })
    const g = groups.get(name)
    const status = p.attendance?.status ?? 'not_checked_in'
    g.total++
    if (AttendanceStatus.countsAsAttended(status)) g.attended++
    if (status === 'late') g.late++
    if (status === 'excused' || status === 'sick') g.excused++
    if (status === 'absent' || status === 'not_checked_in') g.absent++
  }
  return [...groups.values()]
    .sort((a, b) => a.level - b.level || a.position.localeCompare(b.position))
    .map(({ level, ...g }) => ({ ...g, rate: g.total ? round1((g.attended / g.total) * 100) : null }))
}

