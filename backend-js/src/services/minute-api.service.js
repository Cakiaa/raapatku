import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service'
import { now } from '../core/dates'
import { config } from '../config'
import { ExportService, MIME } from './export.service'
import { MinuteService } from './minute.service'
import { ArchiveService } from './archive.service'
import { ArsipBerkasClient, describe } from './arsip-berkas.client'

const FORMATS = ['pdf', 'docx']

/**
 * Kirim berkas notulensi terbit ke API aplikasi lain (ARCHIVE_API_URL): HTTP POST multipart/form-data berisi
 * `file` (PDF/Word, sama dengan unduhan di aplikasi) dan `metadata` (JSON, kolom sama dengan arsip database).
 * Penerbitan tidak pernah gagal karena API: kegagalan dicatat di meeting_minutes.api_send_* dan dicoba ulang
 * penjadwal (rapatku:send-minutes-api). Header Idempotency-Key per notulensi & versi, jadi aman dikirim ulang.
 */
@Injectable()
@Dependencies(PrismaService, MinuteService, ExportService, ArchiveService)
export class MinuteApiService {
  constructor(prisma, minutes, exporter, archive) {
    this.prisma = prisma
    this.minutes = minutes
    this.exporter = exporter
    this.archive = archive
    this.inflight = new Set()
  }

  get db() {
    return this.prisma.db
  }

  get enabled() {
    return Boolean(config.archiveApi.url)
  }

  /** Kirim di latar belakang (dipanggil setelah penerbitan di-commit); respons API RapatKu tidak menunggu. */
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

  /** rapatku:send-minutes-api — notulensi terbit yang belum diterima API. */
  async pushPending(limit = 50) {
    if (!this.enabled) return 'Kirim API nonaktif (ARCHIVE_API_URL kosong).'
    const rows = await this.db.meetingMinute.findMany({
      where: { status: 'published', api_sent_at: null, deleted_at: null },
      select: { id: true },
      orderBy: { published_at: 'asc' },
      take: limit,
    })
    if (!rows.length) return 'Tidak ada notulensi yang menunggu.'
    const r = await this.push(rows.map((m) => m.id))
    return `Terkirim: ${r.sent}, gagal: ${r.failed}`
  }

  async push(ids) {
    const result = { sent: 0, failed: 0 }
    for (const id of ids) {
      try {
        if (!(await this.send(id))) continue
        await this.db.meetingMinute.update({ where: { id }, data: { api_sent_at: now(), api_send_error: null, api_send_attempts: { increment: 1 } } })
        result.sent++
      } catch (e) {
        await this.markFailed(id, e)
        result.failed++
      }
    }
    return result
  }

  /** false = bukan notulensi terbit (tidak perlu dikirim). */
  async send(id) {
    const metadata = await this.archive.record(id)
    if (!metadata) return false
    const format = this.format()
    const data = await this.minutes.exportData(id)
    const buffer = format === 'pdf' ? await this.exporter.minutePdf(data) : await this.exporter.minuteDocx(data)

    if (config.archiveApi.type === 'arsip-berkas') {
      this.arsipBerkas ??= new ArsipBerkasClient()
      const filename = this.exporter.filename(`notulensi-${metadata.kode_rapat}-v${metadata.versi}`, format)
      await this.arsipBerkas.upload({ filename, buffer, mime: MIME[format], description: describe(metadata) })
      return true
    }

    const form = new FormData()
    form.append('metadata', JSON.stringify(metadata))
    form.append('file', new Blob([buffer], { type: MIME[format] }), this.exporter.filename(`notulensi-${metadata.kode_rapat}`, format))

    const headers = { Accept: 'application/json', 'Idempotency-Key': `rapatku-notulensi-${id}-v${metadata.versi}` }
    if (config.archiveApi.token) headers.Authorization = `Bearer ${config.archiveApi.token}`
    const res = await fetch(config.archiveApi.url, { method: 'POST', headers, body: form, signal: AbortSignal.timeout(config.archiveApi.timeoutMs) })
    if (!res.ok) {
      const body = (await res.text().catch(() => '')).replace(/\s+/g, ' ').trim()
      throw new Error(`HTTP ${res.status}${body ? `: ${[...body].slice(0, 200).join('')}` : ''}`)
    }
    return true
  }

  async markFailed(id, error) {
    const cause = error?.cause
    const message = [error?.message ?? error, cause?.code ?? cause?.message].filter(Boolean).join(' — ')
    console.error(`[api-arsip] notulensi #${id} gagal dikirim: ${message}`)
    await this.db.meetingMinute
      .update({ where: { id }, data: { api_send_error: [...message].slice(0, 500).join(''), api_send_attempts: { increment: 1 } } })
      .catch(() => {})
  }

  format() {
    const format = String(config.archiveApi.format).toLowerCase()
    if (!FORMATS.includes(format)) throw new Error(`ARCHIVE_API_FORMAT tidak valid: ${config.archiveApi.format} (pdf | docx)`)
    return format
  }
}
