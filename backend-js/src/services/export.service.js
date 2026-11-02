import path from 'node:path'
import ExcelJS from 'exceljs'
import pdfmake from 'pdfmake'
import robotoFonts from 'pdfmake/fonts/Roboto'
import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx'
import { Injectable } from '@nestjs/common'
import { config, slug } from '../config'
import { dayMonthYearTime, fmt, now } from '../core/dates'

const fontDir = path.dirname(robotoFonts.Roboto.normal)
pdfmake.setFonts(robotoFonts)
pdfmake.setUrlAccessPolicy(() => false)
pdfmake.setLocalAccessPolicy((p) => path.resolve(p).startsWith(fontDir))

const NAVY = '#14284b'
const MUTED = '#5b6b82'
const GRID = '#c6cfdc'
const MM = 2.8346

export const MIME = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

/** Pembuatan berkas resmi (PDF, Excel, Word) di backend agar isi sama persis dengan database. */
@Injectable()
export class ExportService {
  filename(base, ext) {
    return `${slug(base)}.${ext}`
  }

  printedAt() {
    return dayMonthYearTime(now(), config.rapatku.timezone)
  }

  // ---------- PDF ----------

  /** Kerangka dokumen: kop instansi, isi, footer "Dicetak ...". */
  async pdf(content, { orientation = 'portrait', title = '' } = {}) {
    const printedAt = this.printedAt()
    const doc = {
      info: { title, creator: config.app.name },
      pageSize: 'A4',
      pageOrientation: orientation,
      pageMargins: [18 * MM, 22 * MM, 18 * MM, 20 * MM],
      defaultStyle: { font: 'Roboto', fontSize: 10.5, color: NAVY, lineHeight: 1.2 },
      styles: {
        inst: { fontSize: 14, bold: true },
        sub: { fontSize: 9, color: MUTED },
        h1: { fontSize: 13, bold: true, alignment: 'center', margin: [0, 4, 0, 2] },
        h2: { fontSize: 11, bold: true, margin: [0, 14, 0, 4] },
        muted: { color: MUTED },
        th: { bold: true, color: '#ffffff', fontSize: 9.5, fillColor: NAVY },
        td: { fontSize: 9.5 },
      },
      footer: (_page, _count) => ({ text: `Dicetak ${printedAt}`, alignment: 'right', fontSize: 8, color: '#8494aa', margin: [18 * MM, 6, 18 * MM, 0] }),
      content: [
        { text: config.rapatku.institution_name, style: 'inst' },
        { text: 'Dokumen dihasilkan oleh RapatKu', style: 'sub' },
        {
          canvas: [
            { type: 'line', x1: 0, y1: 4, x2: orientation === 'landscape' ? 770 : 520, y2: 4, lineWidth: 1, lineColor: NAVY },
            { type: 'line', x1: 0, y1: 6.5, x2: orientation === 'landscape' ? 770 : 520, y2: 6.5, lineWidth: 1, lineColor: NAVY },
          ],
          margin: [0, 0, 0, 14],
        },
        ...content,
      ],
    }
    return Buffer.from(await pdfmake.createPdf(doc).getBuffer())
  }

  h2(text) {
    return {
      stack: [
        { text, style: 'h2' },
        { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 520, y2: 0, lineWidth: 0.5, lineColor: '#dde3ec' }], margin: [0, 0, 0, 6] },
      ],
      unbreakable: true,
    }
  }

  meta(rows) {
    return {
      table: { widths: ['30%', '*'], body: rows.map(([k, v]) => [{ text: k, style: 'muted' }, { text: v ?? '-' }]) },
      layout: 'noBorders',
    }
  }

  grid(headers, rows, widths) {
    return {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: widths ?? headers.map(() => '*'),
        body: [headers.map((h) => ({ text: String(h), style: 'th' })), ...rows.map((r) => r.map((c) => ({ text: String(c ?? ''), style: 'td' })))],
      },
      layout: { hLineColor: GRID, vLineColor: GRID, hLineWidth: () => 0.75, vLineWidth: () => 0.75, paddingLeft: () => 5, paddingRight: () => 5, paddingTop: () => 4, paddingBottom: () => 4 },
    }
  }

  /** Laporan rekap (exports/report.blade.php). */
  reportPdf({ title, period, summary, sections }) {
    const keys = Object.keys(summary)
    const content = [
      { text: title, style: 'h1' },
      { text: `Periode ${period}`, style: 'muted', alignment: 'center', margin: [0, 0, 0, 8] },
      {
        table: {
          widths: keys.map(() => '*'),
          body: [keys.map((k) => ({ text: k, style: 'th' })), keys.map((k) => ({ text: String(summary[k]), fontSize: 12, bold: true }))],
        },
        layout: { hLineColor: GRID, vLineColor: GRID },
        margin: [0, 4, 0, 6],
      },
    ]
    for (const s of sections) {
      content.push(this.h2(s.title))
      if (s.rows.length) {
        content.push(this.grid(['No', ...s.headers], s.rows.map((r, i) => [i + 1, ...r]), ['auto', ...s.headers.map(() => '*')]))
      } else {
        content.push({ text: 'Tidak ada data.', style: 'muted' })
      }
    }
    return this.pdf(content, { orientation: 'landscape', title })
  }

  /** Rekap absensi satu rapat (exports/attendance.blade.php). */
  attendancePdf({ meeting, rows, recap, statusLabels, dateLabel, timeLabel, placeLabel }) {
    const content = [
      { text: 'REKAP ABSENSI RAPAT', style: 'h1' },
      { text: meeting.code, style: 'muted', alignment: 'center', margin: [0, 0, 0, 8] },
      this.meta([
        ['Judul rapat', meeting.title],
        ['Hari, tanggal', dateLabel],
        ['Waktu', timeLabel],
        ['Tempat', placeLabel],
        ['Pimpinan', meeting.leader?.name],
        ['Kehadiran peserta wajib', `${recap.required_attended} dari ${recap.required} (${recap.required_attendance_rate ?? 0}%)`],
      ]),
      this.h2('Ringkasan'),
      this.grid(Object.values(statusLabels), [Object.keys(statusLabels).map((s) => recap.by_status[s] ?? 0)]),
      this.h2('Kehadiran per kategori'),
      this.grid(
        ['Kategori', 'Diundang', 'Hadir', 'Terlambat', 'Izin/Sakit', 'Tidak hadir', 'Kehadiran (%)'],
        (recap.by_position ?? []).map((c) => [c.position, c.total, c.attended, c.late, c.excused, c.absent, c.rate ?? '-']),
      ),
      this.h2('Daftar peserta'),
      this.grid(
        ['No', 'Nama', 'Jabatan', 'Kategori', 'Konfirmasi', 'Status', 'Jam hadir', 'Cara absen', 'Keterangan'],
        rows.map((r, i) => [i + 1, r.name, r.position, r.required, r.confirmation, r.status, r.checked_in, r.method, r.note]),
        ['auto', '*', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto', '*'],
      ),
      {
        text: 'Jam hadir dicatat menurut jam server saat peserta menekan "Absen sekarang" di tautan rapat (dengan kode verifikasi). Untuk rapat online, absen menandakan peserta menyatakan hadir pada waktu tersebut, bukan bukti mengikuti rapat secara penuh.',
        style: 'muted',
        fontSize: 8.5,
        margin: [0, 10, 0, 0],
      },
    ]
    return this.pdf(content, { orientation: 'landscape', title: `Rekap absensi ${meeting.title}` })
  }

  /** Notulensi (exports/minute.blade.php). */
  minutePdf(d) {
    const { minute, meeting, decisions, attendance, actionItems } = d
    const all = [...attendance.present, ...attendance.absent]
    const pre = (v) => ({ text: v || '-', preserveLeadingSpaces: true })
    const content = [
      { text: 'NOTULENSI RAPAT', style: 'h1' },
      { text: `${meeting.code}${minute.status !== 'published' ? ` — ${d.statusLabel}` : ''}`, style: 'muted', alignment: 'center', margin: [0, 0, 0, 8] },
      this.meta([
        ['Judul rapat', meeting.title],
        ['Hari, tanggal', d.dateLabel],
        ['Waktu', d.timeLabel],
        ['Tempat', d.placeLabel],
        ['Pimpinan rapat', meeting.leader?.name],
        ['Notulis', minute.minute_taker?.name ?? meeting.minute_taker?.name ?? '-'],
        ['Kehadiran', `${attendance.present.length} hadir dari ${all.length} undangan`],
      ]),
      this.h2('Agenda'),
      pre(meeting.agenda),
      this.h2('Ringkasan pembahasan'),
      pre(minute.discussion_summary),
    ]
    if (minute.issues?.trim()) content.push(this.h2('Masalah'), pre(minute.issues))
    if (minute.proposals?.trim()) content.push(this.h2('Usulan'), pre(minute.proposals))
    content.push(this.h2('Keputusan'))
    if (!decisions.length) content.push({ text: 'Tidak ada keputusan yang dicatat.', style: 'muted' })
    for (const dec of decisions) {
      content.push({ text: `${dec.sequence}. ${dec.title}`, bold: true, margin: [0, 4, 0, 0] })
      if (dec.description) content.push(pre(dec.description))
    }
    content.push(this.h2('Kesimpulan'), pre(minute.conclusion))
    if (actionItems.length) {
      content.push(
        this.h2('Tindak lanjut'),
        this.grid(['No', 'Tugas', 'Penanggung jawab', 'Tenggat'], actionItems.map((a, i) => [i + 1, a.title, a.assignee_name ?? '-', a.due_label ?? '-']), ['auto', '*', '25%', '16%']),
      )
    }
    content.push({
      stack: [
        this.h2('Daftar hadir'),
        this.grid(
          ['No', 'Nama', 'Jabatan', 'Status'],
          all.map((p, i) => [i + 1, `${p.name}${p.is_required ? '' : ' (opsional)'}`, p.position ?? '-', p.status_label]),
          ['auto', '*', '28%', '18%'],
        ),
      ],
      unbreakable: all.length <= 25,
    })
    if (minute.attendance_notes?.trim()) content.push({ text: `Catatan kehadiran: ${minute.attendance_notes}`, style: 'muted', margin: [0, 6, 0, 0] })
    content.push({
      unbreakable: true,
      margin: [0, 36, 0, 0],
      columns: [
        { stack: ['Notulis,', ' ', { text: '', margin: [0, 45, 0, 0] }, { text: minute.minute_taker?.name ?? '-', bold: true }], alignment: 'center' },
        {
          stack: [
            'Mengetahui,',
            'Pimpinan rapat',
            { text: '', margin: [0, 45, 0, 0] },
            { text: meeting.leader?.name ?? '', bold: true },
            ...(minute.approved_at ? [{ text: `Disetujui ${d.approvedLabel}`, style: 'muted' }] : []),
          ],
          alignment: 'center',
        },
      ],
    })
    return this.pdf(content, { title: `Notulensi ${meeting.title}` })
  }

  // ---------- Excel ----------

  /** @param sheets { [nama]: { headers: string[], rows: any[][], title?: string } } */
  async xlsx(sheets) {
    const book = new ExcelJS.Workbook()
    book.creator = config.app.name
    book.company = config.rapatku.institution_name
    for (const [name, s] of Object.entries(sheets)) {
      const sheet = book.addWorksheet(name.replace(/[\\/?*[\]:]/g, '').slice(0, 31))
      let row = 1
      if (s.title) {
        sheet.getCell('A1').value = s.title
        sheet.getCell('A1').font = { bold: true, size: 13 }
        sheet.getCell('A2').value = `${config.rapatku.institution_name} — dicetak ${fmt(now(), config.rapatku.timezone, 'dd/MM/yyyy HH:mm')}`
        sheet.getCell('A2').font = { italic: true, color: { argb: 'FF5B6B82' } }
        row = 4
      }
      const header = sheet.getRow(row)
      s.headers.forEach((h, i) => {
        const cell = header.getCell(i + 1)
        cell.value = h
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14284B' } }
        cell.alignment = { vertical: 'middle' }
      })
      s.rows.forEach((r, ri) => {
        const line = sheet.getRow(row + 1 + ri)
        r.forEach((v, ci) => {
          line.getCell(ci + 1).value = v === null || v === undefined ? null : v
        })
      })
      const border = { style: 'thin', color: { argb: 'FFDDE3EC' } }
      if (s.rows.length) {
        for (let r = row; r <= row + s.rows.length; r++) {
          for (let c = 1; c <= s.headers.length; c++) sheet.getRow(r).getCell(c).border = { top: border, left: border, bottom: border, right: border }
        }
      }
      // Lebar kolom otomatis (setAutoSize).
      s.headers.forEach((h, i) => {
        const lengths = [String(h).length, ...s.rows.map((r) => String(r[i] ?? '').length)]
        sheet.getColumn(i + 1).width = Math.min(60, Math.max(8, ...lengths) + 2)
      })
      sheet.views = [{ state: 'frozen', xSplit: 0, ySplit: row }]
    }
    return Buffer.from(await book.xlsx.writeBuffer())
  }

  // ---------- Word ----------

  /** Notulensi DOCX disusun langsung (bukan konversi HTML) agar struktur rapi & stabil. */
  async minuteDocx(d) {
    const { minute, meeting, decisions, attendance, actionItems } = d
    const text = (value) =>
      new Paragraph({
        spacing: { after: 80 },
        children: String(value || '-')
          .split(/\r\n|\n/)
          .map((line, i) => new TextRun({ text: line, break: i > 0 ? 1 : 0 })),
      })
    const h2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 80 }, children: [new TextRun({ text: t, bold: true, size: 24, color: '14284B' })] })
    const cell = (t, width, opts = {}) =>
      new TableCell({
        width: { size: width, type: WidthType.DXA },
        shading: opts.head ? { type: ShadingType.CLEAR, fill: '14284B', color: 'auto' } : undefined,
        children: [new Paragraph({ children: [new TextRun({ text: String(t ?? ''), bold: opts.head, color: opts.head ? 'FFFFFF' : opts.color })] })],
      })
    const gridBorders = { top: b(), bottom: b(), left: b(), right: b(), insideHorizontal: b(), insideVertical: b() }
    function b() {
      return { style: BorderStyle.SINGLE, size: 4, color: 'C6CFDC' }
    }
    const grid = (cols, rows) =>
      new Table({
        borders: gridBorders,
        rows: [new TableRow({ tableHeader: true, children: cols.map(([h, w]) => cell(h, w, { head: true })) }), ...rows.map((r) => new TableRow({ children: r.map((v, i) => cell(v, cols[i][1])) }))],
      })
    const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
    const plain = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none }

    const children = [
      new Paragraph({ children: [new TextRun({ text: config.rapatku.institution_name, bold: true, size: 26 })] }),
      new Paragraph({ border: { bottom: { style: BorderStyle.DOUBLE, size: 6, color: '14284B' } }, children: [] }),
      new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [new TextRun({ text: 'NOTULENSI RAPAT', bold: true, size: 28 })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${meeting.code}${minute.status !== 'published' ? ` — ${d.statusLabel}` : ''}`, color: '5B6B82' })] }),
      new Table({
        borders: plain,
        rows: [
          ['Judul rapat', meeting.title],
          ['Hari, tanggal', d.dateLabel],
          ['Waktu', d.timeLabel],
          ['Tempat', d.placeLabel],
          ['Pimpinan rapat', meeting.leader?.name],
          ['Notulis', minute.minute_taker?.name ?? '-'],
        ].map(([k, v]) => new TableRow({ children: [cell(k, 2600, { color: '5B6B82' }), cell(v, 6400)] })),
      }),
      h2('Agenda'),
      text(meeting.agenda),
      h2('Ringkasan pembahasan'),
      text(minute.discussion_summary),
    ]
    if (minute.issues?.trim()) children.push(h2('Masalah'), text(minute.issues))
    if (minute.proposals?.trim()) children.push(h2('Usulan'), text(minute.proposals))
    children.push(h2('Keputusan'))
    if (!decisions.length) children.push(new Paragraph({ children: [new TextRun({ text: 'Tidak ada keputusan yang dicatat.', color: '5B6B82' })] }))
    for (const dec of decisions) {
      children.push(new Paragraph({ children: [new TextRun({ text: `${dec.sequence}. ${dec.title}`, bold: true })] }))
      if (dec.description) children.push(text(dec.description))
    }
    children.push(h2('Kesimpulan'), text(minute.conclusion))
    if (actionItems.length) {
      children.push(
        h2('Tindak lanjut'),
        grid([['No', 600], ['Tugas', 4400], ['Penanggung jawab', 2400], ['Tenggat', 1600]], actionItems.map((a, i) => [i + 1, a.title, a.assignee_name ?? '-', a.due_label ?? '-'])),
      )
    }
    children.push(
      h2('Daftar hadir'),
      grid(
        [['No', 600], ['Nama', 4000], ['Jabatan', 2600], ['Status', 1800]],
        [...attendance.present, ...attendance.absent].map((p, i) => [i + 1, `${p.name}${p.is_required ? '' : ' (opsional)'}`, p.position ?? '-', p.status_label]),
      ),
      new Paragraph({ children: [] }),
      new Paragraph({ children: [] }),
      new Table({
        borders: plain,
        rows: [
          new TableRow({
            children: [
              signCell(['Notulis,'], minute.minute_taker?.name ?? '-'),
              signCell(['Mengetahui, Pimpinan rapat'], meeting.leader?.name ?? ''),
            ],
          }),
        ],
      }),
    )
    function signCell(lines, name) {
      return new TableCell({
        width: { size: 4500, type: WidthType.DXA },
        children: [
          ...lines.map((l) => new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun(l)] })),
          new Paragraph({ children: [] }),
          new Paragraph({ children: [] }),
          new Paragraph({ children: [] }),
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: name, bold: true })] }),
        ],
      })
    }

    const doc = new Document({
      creator: config.app.name,
      styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
      sections: [
        {
          properties: { page: { margin: { top: 1100, bottom: 1100, left: 1100, right: 1100 } } },
          footers: {
            default: new Footer({
              children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `Dicetak ${d.printedAt} — RapatKu`, size: 16, color: '8494AA' })] })],
            }),
          },
          children,
        },
      ],
    })
    return Packer.toBuffer(doc)
  }
}
