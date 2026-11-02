import { Bind, Controller, Dependencies } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service'
import { Gate, can } from '../core/gate'
import { Auth } from '../core/guards'
import { abortUnless, notFound } from '../core/http-errors'
import { fmt, longDate } from '../core/dates'
import { validate } from '../core/validator'
import { sendDownload } from '../core/storage.service'
import { AttendanceMethod, AttendanceStatus, ConfirmationStatus } from '../enums'
import { ReportService } from '../services/report.service'
import { AttendanceService } from '../services/attendance.service'
import { ExportService, MIME } from '../services/export.service'
import { alive } from '../services/scopes'
import { locationLabel, timeRange } from '../services/meeting-labels'
import { Get, RequestArg, ResponseArg, findOrFail } from './routes'

const CATEGORY_HEADERS = ['Kategori', 'Diundang', 'Hadir', 'Terlambat', 'Izin/Sakit', 'Tidak hadir', 'Kehadiran (%)']
const categoryRows = (list) => (list ?? []).map((c) => [c.position, c.total, c.attended, c.late, c.excused, c.absent, c.rate ?? '-'])

@Controller('api/v1')
@Dependencies(PrismaService, Gate, ReportService, AttendanceService, ExportService)
export class ReportController {
  constructor(prisma, gate, reports, attendance, exporter) {
    this.prisma = prisma
    this.gate = gate
    this.reports = reports
    this.attendance = attendance
    this.exporter = exporter
  }

  @Get('reports/meetings')
  @Auth()
  @Bind(RequestArg())
  async meetings(req) {
    return { data: await this.reports.meetingsReport(await this.period(req)) }
  }

  @Get('reports/attendance')
  @Auth()
  @Bind(RequestArg())
  async attendanceReport(req) {
    return { data: await this.reports.attendanceReport(await this.period(req)) }
  }

  @Get('reports/follow-ups')
  @Auth()
  @Bind(RequestArg())
  async followUps(req) {
    return { data: await this.reports.followUpsReport(await this.period(req)) }
  }

  @Get('reports/:type/export')
  @Auth()
  @Bind(RequestArg(), ResponseArg())
  async export(req, res) {
    abortUnless(can(req.user, 'reports.export'), 403)
    const { type } = req.params
    if (!['meetings', 'attendance', 'follow-ups'].includes(type)) notFound()
    const { format } = await validate(req.query, { format: ['required', 'in:pdf,xlsx'] })
    const p = await this.period(req)
    const suffix = `${p.from_local}-sd-${p.to_local}`
    let file
    if (type === 'meetings') file = await this.exportMeetings(await this.reports.meetingsReport(p), format, `laporan-rapat-${suffix}`)
    else if (type === 'attendance') file = await this.exportAttendance(await this.reports.attendanceReport(p), format, `laporan-kehadiran-${suffix}`)
    else file = await this.exportFollowUps(await this.reports.followUpsReport(p), format, `laporan-tindak-lanjut-${suffix}`)
    await req.persistSession?.()
    sendDownload(res, file.buffer, file.name, MIME[format])
  }

  /** Rekap absensi satu rapat (PDF/Excel). */
  @Get('meetings/:meeting/attendance/export')
  @Auth()
  @Bind(RequestArg(), ResponseArg())
  async meetingAttendance(req, res) {
    const meeting = await findOrFail(this.prisma.db.meeting, req.params.meeting, { where: alive, include: { leader: { select: { id: true, name: true } } } })
    await this.gate.authorize(req.user, 'viewAttendance', meeting)
    abortUnless(can(req.user, 'reports.export') || can(req.user, 'attendance.view'), 403)
    const { format } = await validate(req.query, { format: ['required', 'in:pdf,xlsx'] })
    const tz = meeting.timezone

    const participants = await this.prisma.db.meetingParticipant.findMany({
      where: { meeting_id: meeting.id },
      include: { user: { select: { name: true, position: { select: { name: true, level: true } } } }, attendance: true },
    })
    // Urutan sama dengan daftar hadir cetak: jabatan (level) lalu nama.
    participants.sort(
      (a, b) => (a.user.position?.level ?? 9999) - (b.user.position?.level ?? 9999) || a.user.name.localeCompare(b.user.name, 'id'),
    )
    const rows = participants.map((p) => ({
      name: p.user.name,
      position: p.user.position?.name ?? '-',
      required: p.is_required ? 'Wajib' : 'Opsional',
      confirmation: ConfirmationStatus.label(p.confirmation_status),
      status: AttendanceStatus.label(p.attendance?.status ?? 'not_checked_in'),
      checked_in: p.attendance?.checked_in_at ? fmt(p.attendance.checked_in_at, tz, 'HH:mm') : '-',
      method: p.attendance?.method ? AttendanceMethod.label(p.attendance.method) : '-',
      note:
        [
          p.confirmation_note ? `Konfirmasi: ${p.confirmation_note}` : null,
          p.attendance?.correction_reason ? `Koreksi: ${p.attendance.correction_reason}` : null,
          p.attendance?.note,
        ].filter(Boolean).join('; ').trim() || '-',
    }))
    const recap = await this.attendance.recap(meeting)
    const statusLabels = Object.fromEntries(AttendanceStatus.values.map((s) => [s, AttendanceStatus.label(s)]))
    const name = `absensi-${meeting.code}`

    let buffer
    if (format === 'xlsx') {
      buffer = await this.exporter.xlsx({
        Absensi: {
          title: `Rekap absensi ${meeting.code} — ${meeting.title}`,
          headers: ['No', 'Nama', 'Jabatan', 'Kategori', 'Konfirmasi', 'Status', 'Jam hadir', 'Cara absen', 'Keterangan'],
          rows: rows.map((r, i) => [i + 1, ...Object.values(r)]),
        },
        Ringkasan: {
          headers: ['Status', 'Jumlah'],
          rows: [
            ...Object.entries(statusLabels).map(([k, l]) => [l, recap.by_status[k] ?? 0]),
            ['Persentase kehadiran peserta wajib (%)', recap.required_attendance_rate ?? 0],
          ],
        },
        'Per kategori': {
          headers: CATEGORY_HEADERS,
          rows: categoryRows(recap.by_position),
        },
      })
    } else {
      buffer = await this.exporter.attendancePdf({
        meeting,
        rows,
        recap,
        statusLabels,
        dateLabel: longDate(meeting.start_at, tz),
        timeLabel: timeRange(meeting),
        placeLabel: locationLabel(meeting),
      })
    }
    await req.persistSession?.()
    sendDownload(res, buffer, this.exporter.filename(name, format), MIME[format])
  }

  async exportMeetings(r, format, name) {
    const headers = ['Kode', 'Judul', 'Waktu', 'Kategori', 'Jenis', 'Status', 'Pimpinan', 'Peserta', 'Hadir', 'Kehadiran wajib (%)', 'Notulensi']
    const rows = r.rows.map((x) => [x.code, x.title, x.date, x.category, x.type, x.status_label, x.leader, x.participants, x.attended, x.required_rate ?? '-', x.minute_status_label])
    const buffer =
      format === 'xlsx'
        ? await this.exporter.xlsx({
            Rapat: { title: `Laporan rapat ${r.period.label}`, headers, rows },
            'Per kategori': { headers: ['Kategori', 'Jumlah'], rows: r.by_category.map((c) => [c.label, c.total]) },
          })
        : await this.exporter.reportPdf({
            title: 'LAPORAN REKAPITULASI RAPAT',
            period: r.period.label,
            summary: { 'Total rapat': r.total, Selesai: r.by_status.completed, Dibatalkan: r.by_status.cancelled, Terjadwal: r.by_status.scheduled },
            sections: [{ title: 'Daftar rapat', headers, rows }],
          })
    return { buffer, name: this.exporter.filename(name, format) }
  }

  async exportAttendance(r, format, name) {
    const categoryHeadersRows = categoryRows(r.by_position)
    const peopleHeaders = ['Nama', 'Jabatan', 'Bidang', 'Diundang', 'Wajib', 'Hadir', 'Terlambat', 'Izin/Sakit', 'Tidak hadir', 'Kehadiran wajib (%)']
    const people = r.people.map((x) => [x.name, x.position ?? '-', x.department ?? '-', x.invited, x.required, x.present, x.late, x.excused, x.absent, x.required_rate ?? '-'])
    const absentHeaders = ['Nama', 'Rapat', 'Kode', 'Tanggal']
    const absent = r.absent.map((x) => [x.name, x.meeting, x.code, x.date])
    const lateHeaders = ['Nama', 'Rapat', 'Tanggal', 'Check-in']
    const late = r.late.map((x) => [x.name, x.meeting, x.date, x.checked_in_at])
    const buffer =
      format === 'xlsx'
        ? await this.exporter.xlsx({
            'Per peserta': { title: `Laporan kehadiran ${r.period.label}`, headers: peopleHeaders, rows: people },
            'Per kategori': { headers: CATEGORY_HEADERS, rows: categoryHeadersRows },
            'Tidak hadir (wajib)': { headers: absentHeaders, rows: absent },
            Terlambat: { headers: lateHeaders, rows: late },
          })
        : await this.exporter.reportPdf({
            title: 'LAPORAN KEHADIRAN RAPAT',
            period: r.period.label,
            summary: {
              'Rapat dihitung': r.meetings,
              'Kehadiran peserta wajib': `${r.required_rate ?? 0}%`,
              'Undangan wajib': r.required_total,
              'Hadir (wajib)': r.required_attended,
            },
            sections: [
              { title: 'Kehadiran per kategori', headers: CATEGORY_HEADERS, rows: categoryHeadersRows },
              { title: 'Rekap per peserta', headers: peopleHeaders, rows: people },
              { title: 'Peserta wajib tidak hadir', headers: absentHeaders, rows: absent },
              { title: 'Peserta terlambat', headers: lateHeaders, rows: late },
            ],
          })
    return { buffer, name: this.exporter.filename(name, format) }
  }

  async exportFollowUps(r, format, name) {
    const headers = ['Tugas', 'Rapat', 'Keputusan', 'Penanggung jawab', 'Prioritas', 'Tenggat', 'Status', 'Progres (%)', 'Terlambat']
    const rows = r.rows.map((x) => [x.title, x.meeting, x.decision ?? '-', x.assignee, x.priority, x.due_date, x.status_label, x.progress, x.overdue ? 'Ya' : 'Tidak'])
    const minuteHeaders = ['Kode', 'Rapat', 'Status notulensi']
    const minutes = r.unapproved_minutes.map((x) => [x.code, x.title, x.status_label])
    const buffer =
      format === 'xlsx'
        ? await this.exporter.xlsx({
            'Tindak lanjut': { title: `Laporan tindak lanjut ${r.period.label}`, headers, rows },
            'Notulensi belum terbit': { headers: minuteHeaders, rows: minutes },
          })
        : await this.exporter.reportPdf({
            title: 'LAPORAN TINDAK LANJUT RAPAT',
            period: r.period.label,
            summary: { 'Total tugas': r.total, Selesai: r.by_status.done, 'Melewati tenggat': r.overdue, 'Keputusan rapat': r.decisions },
            sections: [
              { title: 'Daftar tugas', headers, rows },
              { title: 'Notulensi belum diterbitkan', headers: minuteHeaders, rows: minutes },
            ],
          })
    return { buffer, name: this.exporter.filename(name, format) }
  }

  async period(req) {
    abortUnless(can(req.user, 'reports.view'), 403)
    const data = await validate(
      req.query,
      { from: ['nullable', 'date_format:Y-m-d'], to: ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'], category: ['nullable', 'string', 'max:50'] },
      { attributes: { from: 'tanggal awal', to: 'tanggal akhir' } },
    )
    return this.reports.period(data.from ?? null, data.to ?? null, data.category ?? null)
  }
}
