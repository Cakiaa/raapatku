import { Injectable, Dependencies } from '@nestjs/common'
import mariadb from 'mariadb'
import { PrismaService } from '../core/prisma.service'
import { fmt, now } from '../core/dates'
import { config } from '../config'
import { categoryLabel, locationLabel } from './meeting-labels'
import { MinuteService } from './minute.service'

const TABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/

/**
 * Salinan notulensi terbit ke database aplikasi arsip sekolah (koneksi kedua, ARCHIVE_DATABASE_URL).
 * Penerbitan tidak pernah gagal karena arsip: kegagalan dicatat di meeting_minutes.archive_* dan
 * dicoba ulang oleh penjadwal (rapatku:archive-minutes). Upsert per sumber_id, jadi aman dikirim ulang.
 */
@Injectable()
@Dependencies(PrismaService, MinuteService)
export class ArchiveService {
  constructor(prisma, minutes) {
    this.prisma = prisma
    this.minutes = minutes
    this.inflight = new Set()
  }

  get db() {
    return this.prisma.db
  }

  get enabled() {
    return Boolean(config.archive.url)
  }

  /** Kirim di latar belakang (dipanggil setelah penerbitan di-commit); respons API tidak menunggu. */
  dispatch(minuteId) {
    if (!this.enabled) return
    const job = this.push([minuteId]).finally(() => this.inflight.delete(job))
    this.inflight.add(job)
  }

  /** Tunggu pengiriman latar belakang selesai (test & shutdown). */
  async settle() {
    await Promise.allSettled([...this.inflight])
  }

  async onModuleDestroy() {
    await this.settle()
  }

  /** rapatku:archive-minutes — notulensi terbit yang belum masuk arsip. */
  async pushPending(limit = 50) {
    if (!this.enabled) return 'Arsip nonaktif (ARCHIVE_DATABASE_URL kosong).'
    const rows = await this.db.meetingMinute.findMany({
      where: { status: 'published', archived_at: null, deleted_at: null },
      select: { id: true },
      orderBy: { published_at: 'asc' },
      take: limit,
    })
    if (!rows.length) return 'Tidak ada notulensi yang menunggu.'
    const r = await this.push(rows.map((m) => m.id))
    return `Diarsipkan: ${r.archived}, gagal: ${r.failed}`
  }

  /** Satu koneksi per batch: volume kecil, dan server arsip yang mati tidak meninggalkan pool menggantung. */
  async push(ids) {
    const result = { archived: 0, failed: 0 }
    let conn
    try {
      conn = await this.connect()
    } catch (e) {
      for (const id of ids) await this.markFailed(id, e)
      result.failed = ids.length
      return result
    }
    try {
      for (const id of ids) {
        try {
          const record = await this.record(id)
          if (!record) continue
          await this.upsert(conn, record)
          await this.db.meetingMinute.update({ where: { id }, data: { archived_at: now(), archive_error: null, archive_attempts: { increment: 1 } } })
          result.archived++
        } catch (e) {
          await this.markFailed(id, e)
          result.failed++
        }
      }
    } finally {
      await conn.end().catch(() => conn.destroy())
    }
    return result
  }

  async markFailed(id, error) {
    const message = `${error?.code ? `${error.code}: ` : ''}${error?.message ?? error}`
    console.error(`[arsip] notulensi #${id} gagal diarsipkan: ${message}`)
    await this.db.meetingMinute
      .update({ where: { id }, data: { archive_error: [...message].slice(0, 500).join(''), archive_attempts: { increment: 1 } } })
      .catch(() => {})
  }

  connect() {
    const u = new URL(config.archive.url)
    return mariadb.createConnection({
      host: u.hostname,
      port: Number(u.port || 3306),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: u.pathname.replace(/^\//, ''),
      connectTimeout: config.archive.connectTimeoutMs,
      socketTimeout: config.archive.connectTimeoutMs * 6,
      charset: 'utf8mb4',
    })
  }

  table() {
    const name = config.archive.table
    if (!TABLE_NAME.test(name)) throw new Error(`ARCHIVE_TABLE tidak valid: ${name}`)
    return name
  }

  async upsert(conn, record) {
    const cols = Object.keys(record)
    const updates = cols.filter((c) => c !== 'sumber' && c !== 'sumber_id').map((c) => `\`${c}\` = VALUES(\`${c}\`)`)
    await conn.query(
      `INSERT INTO \`${this.table()}\` (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
       ON DUPLICATE KEY UPDATE ${updates.join(', ')}`,
      Object.values(record).map((v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v)),
    )
  }

  /**
   * Baris arsip dari notulensi terbit (juga metadata kiriman API, lihat MinuteApiService). Waktu ditulis sebagai
   * jam dinding zona rapat; kolom JSON berupa objek. null = tidak perlu diarsipkan.
   */
  async record(id) {
    const minute = await this.db.meetingMinute.findFirst({
      where: { id, status: 'published', deleted_at: null },
      include: {
        meeting: { include: { leader: { select: { name: true } } } },
        minute_taker: { select: { name: true } },
        approver: { select: { name: true } },
        publisher: { select: { name: true } },
      },
    })
    if (!minute) return null
    const m = minute.meeting
    const tz = m.timezone || config.rapatku.timezone
    const local = (d) => (d ? fmt(d, tz, 'yyyy-MM-dd HH:mm:ss') : null)

    const decisions = await this.minutes.decisionsOf(minute.id, { sequence: true, title: true, description: true })
    const attendance = await this.minutes.attendanceLists(m)
    const items = Array.isArray(minute.action_items) ? minute.action_items : []
    const assigneeIds = [...new Set(items.map((a) => Number(a?.assignee_id)).filter(Boolean))]
    const users = assigneeIds.length ? await this.db.user.findMany({ where: { id: { in: assigneeIds } }, select: { id: true, name: true } }) : []
    const names = Object.fromEntries(users.map((u) => [u.id, u.name]))

    return {
      sumber: 'rapatku',
      sumber_id: minute.id,
      kode_rapat: m.code,
      judul_rapat: m.title,
      kategori: categoryLabel(m.category),
      agenda: m.agenda,
      waktu_mulai: local(m.start_at),
      waktu_selesai: local(m.end_at),
      zona_waktu: tz,
      tempat: locationLabel(m) || null,
      pimpinan_rapat: m.leader?.name ?? null,
      notulis: minute.minute_taker?.name ?? null,
      ringkasan_pembahasan: minute.discussion_summary,
      permasalahan: minute.issues,
      usulan: minute.proposals,
      kesimpulan: minute.conclusion,
      catatan_kehadiran: minute.attendance_notes,
      keputusan: decisions.map((d) => ({ urutan: d.sequence, judul: d.title, uraian: d.description })),
      tindak_lanjut: items
        .filter((a) => a?.title)
        .map((a) => ({
          judul: a.title,
          uraian: a.description ?? null,
          penanggung_jawab: a.assignee_name ?? names[Number(a.assignee_id)] ?? null,
          tenggat: a.due_date ? String(a.due_date).slice(0, 10) : null,
          prioritas: a.priority ?? 'medium',
        })),
      daftar_hadir: { hadir: attendance.present, tidak_hadir: attendance.absent },
      jumlah_hadir: attendance.present.length,
      jumlah_peserta: attendance.present.length + attendance.absent.length,
      versi: minute.version,
      disetujui_oleh: minute.approver?.name ?? null,
      disetujui_pada: local(minute.approved_at),
      diterbitkan_oleh: minute.publisher?.name ?? null,
      diterbitkan_pada: local(minute.published_at ?? now()),
    }
  }
}
