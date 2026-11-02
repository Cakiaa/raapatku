import ExcelJS from 'exceljs'
import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service'
import { AuditLogger } from '../core/audit.service'
import { now } from '../core/dates'
import { randomString } from '../core/crypto'
import { slug } from '../config'
import { Morph } from '../enums'
import { ExportService } from './export.service'
import { hashPassword } from './user.service'
import { whatsappNumber } from './users/phone'

export const MAX_IMPORT_ROWS = 1000

/** Domain pengganti untuk peserta tanpa email (.invalid dijamin tidak pernah menerima email, RFC 2606). */
export const NO_EMAIL_DOMAIN = 'tanpa-email.invalid'
export const isPlaceholderEmail = (email) => String(email ?? '').toLowerCase().endsWith(`@${NO_EMAIL_DOMAIN}`)
export const placeholderEmail = (name) => `${slug(name).slice(0, 40) || 'peserta'}.${randomString(6).toLowerCase()}@${NO_EMAIL_DOMAIN}`

/** Kolom template impor. Header berkas dicocokkan tanpa peduli huruf besar/kecil. */
const COLUMNS = {
  name: ['nama', 'nama lengkap', 'name'],
  email: ['email', 'e-mail', 'surel'],
  phone: ['no whatsapp', 'nomor whatsapp', 'whatsapp', 'no wa', 'wa', 'no hp', 'nomor hp', 'hp', 'telepon', 'phone'],
  nip: ['nip', 'nuptk', 'nomor induk'],
  category: ['kategori', 'jabatan', 'posisi'],
  department: ['bidang', 'departemen', 'unit'],
}

/** Sebutan lain untuk kategori, mis. "staff" → Staf, "waka" → Wakil Kepala Sekolah. */
const CATEGORY_ALIASES = {
  staff: 'STAF',
  'staf tu': 'STAF',
  'staf tata usaha': 'STAF',
  waka: 'WAKA',
  wakasek: 'WAKA',
  'wakil kepsek': 'WAKA',
  'wakil kepala': 'WAKA',
  kepsek: 'KS',
  pegawai: 'KRY',
}

/** Sel hasil ekspor dari web kadang berisi entitas HTML (mis. NI&#039;MAH) — ubah ke karakter aslinya. */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
export const decodeEntities = (v) =>
  v.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
const PHONE = /^\+?[0-9\s-]{9,20}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Isi sel ExcelJS → teks (hyperlink email, rich text, rumus, angka). */
function cellText(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') return value.text
    if (Array.isArray(value.richText)) return value.richText.map((r) => r.text).join('')
    if ('result' in value) return cellText(value.result)
    if (value instanceof Date) return value.toISOString().slice(0, 10)
  }
  return String(value)
}

/** CSV sederhana: pemisah , ; atau tab (dideteksi dari header), mendukung kolom bertanda kutip. */
export function parseCsv(text) {
  const clean = text.replace(/^﻿/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = [';', '\t', ','].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0]
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === delimiter) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

@Injectable()
@Dependencies(PrismaService, AuditLogger, ExportService)
export class UserImportService {
  constructor(prisma, audit, exporter) {
    this.prisma = prisma
    this.audit = audit
    this.exporter = exporter
  }

  get db() {
    return this.prisma.db
  }

  /** Template Excel: sheet Peserta (header + contoh) dan sheet Kategori (nilai yang diterima). */
  async template() {
    const positions = await this.db.position.findMany({ where: { deleted_at: null, is_active: true }, orderBy: [{ level: 'asc' }, { name: 'asc' }] })
    const departments = await this.db.department.findMany({ where: { deleted_at: null, is_active: true }, orderBy: { name: 'asc' } })
    return this.exporter.xlsx({
      Peserta: {
        headers: ['Nama', 'Email', 'No WhatsApp', 'NIP', 'Kategori', 'Bidang'],
        rows: [
          ['Ahmad Fauzi, S.Pd.', 'ahmad.fauzi@sekolah.sch.id', '081234567890', '', 'Guru', 'Dewan Guru'],
          ['Siti Aminah', 'siti.aminah@sekolah.sch.id', '081298765432', '', 'Staf', 'Tata Usaha'],
          ['Budi Santoso, S.Pd.', 'budi.santoso@sekolah.sch.id', '081355512345', '', 'Wakil Kepala Sekolah', 'Bidang Kurikulum'],
          ['Joko Susilo', '', '', '', 'Karyawan', ''],
        ],
      },
      Kategori: { headers: ['Kategori yang diterima'], rows: positions.map((p) => [p.name]) },
      Bidang: { headers: ['Bidang yang diterima (opsional)'], rows: departments.map((d) => [d.name]) },
    })
  }

  /** Baca berkas → { headers, rows: [{ line, values }] }. */
  async readFile(file) {
    const ext = String(file.originalname.split('.').pop() ?? '').toLowerCase()
    let table
    if (ext === 'csv' || ext === 'txt') {
      table = parseCsv(file.buffer.toString('utf8'))
    } else {
      const book = new ExcelJS.Workbook()
      await book.xlsx.load(file.buffer)
      const sheet = book.worksheets[0]
      table = []
      sheet?.eachRow({ includeEmpty: true }, (row, n) => {
        const values = []
        row.eachCell({ includeEmpty: true }, (cell, col) => {
          values[col - 1] = cellText(cell.value)
        })
        table[n - 1] = values
      })
    }
    const [header = [], ...body] = table.map((r) => (r ?? []).map((v) => decodeEntities(String(v ?? '')).trim()))
    return { header, rows: body.map((values, i) => ({ line: i + 2, values })) }
  }

  /**
   * Validasi seluruh baris. Hasil: { valid: [...data siap simpan], invalid: [{ row, name, errors }] }.
   * Impor bersifat semua-atau-tidak-sama-sekali: bila ada baris salah, tidak ada yang disimpan.
   */
  async validate({ header, rows }) {
    const index = {}
    header.forEach((h, i) => {
      const key = Object.keys(COLUMNS).find((k) => COLUMNS[k].includes(norm(h)))
      if (key && index[key] === undefined) index[key] = i
    })
    // Email opsional: kolomnya boleh tidak ada sama sekali.
    const missing = ['name', 'category'].filter((k) => index[k] === undefined)
    if (missing.length) {
      const label = { name: 'Nama', category: 'Kategori' }
      return { headerError: `Kolom wajib tidak ditemukan: ${missing.map((k) => label[k]).join(', ')}. Gunakan template impor.` }
    }

    const filled = rows.filter((r) => r.values.some((v) => v !== ''))
    if (!filled.length) return { headerError: 'Berkas tidak berisi data peserta.' }
    if (filled.length > MAX_IMPORT_ROWS) return { headerError: `Maksimal ${MAX_IMPORT_ROWS} baris per impor.` }

    const positions = await this.db.position.findMany({ where: { deleted_at: null } })
    const departments = await this.db.department.findMany({ where: { deleted_at: null } })
    const positionOf = (value) => {
      const n = norm(value)
      const code = CATEGORY_ALIASES[n]
      return positions.find((p) => (code ? p.code === code : norm(p.name) === n || norm(p.code) === n))
    }
    const departmentOf = (value) => departments.find((d) => norm(d.name) === norm(value) || norm(d.code) === norm(value))

    const get = (r, key) => (index[key] === undefined ? '' : (r.values[index[key]] ?? '').trim())
    const emails = filled.map((r) => get(r, 'email').toLowerCase()).filter(Boolean)
    const nips = filled.map((r) => get(r, 'nip')).filter(Boolean)
    const takenEmails = new Set(
      (await this.db.user.findMany({ where: { email: { in: emails } }, select: { email: true } })).map((u) => u.email.toLowerCase()),
    )
    const takenNips = new Set((await this.db.user.findMany({ where: { nip: { in: nips } }, select: { nip: true } })).map((u) => u.nip))
    const seenEmail = new Map()
    const seenNip = new Map()

    const valid = []
    const invalid = []
    for (const r of filled) {
      const errors = []
      const name = get(r, 'name')
      const email = get(r, 'email')
      const phone = get(r, 'phone')
      const nip = get(r, 'nip')
      const category = get(r, 'category')
      const department = get(r, 'department')

      if (!name) errors.push('Nama wajib diisi.')
      else if ([...name].length > 150) errors.push('Nama maksimal 150 karakter.')

      // Email opsional; bila kosong, alamat pengganti dibuat saat disimpan.
      if (email) {
        if (!EMAIL.test(email) || email.length > 255) errors.push(`Email "${email}" tidak valid.`)
        else if (takenEmails.has(email.toLowerCase())) errors.push(`Email ${email} sudah terdaftar.`)
        else if (seenEmail.has(email.toLowerCase())) errors.push(`Email ${email} sama dengan baris ${seenEmail.get(email.toLowerCase())}.`)
      }

      if (phone && !PHONE.test(phone)) errors.push(`No WhatsApp "${phone}" hanya boleh berisi angka, spasi, tanda + atau -.`)

      if (nip && nip.length > 30) errors.push('NIP maksimal 30 karakter.')
      else if (nip && takenNips.has(nip)) errors.push(`NIP ${nip} sudah terdaftar.`)
      else if (nip && seenNip.has(nip)) errors.push(`NIP ${nip} sama dengan baris ${seenNip.get(nip)}.`)

      const position = category ? positionOf(category) : null
      if (!category) errors.push('Kategori wajib diisi (Karyawan, Staf, Guru, atau Wakil Kepala Sekolah).')
      else if (!position) errors.push(`Kategori "${category}" tidak dikenal. Pilih: ${positions.map((p) => p.name).join(', ')}.`)

      const dept = department ? departmentOf(department) : null
      if (department && !dept) errors.push(`Bidang "${department}" tidak dikenal.`)

      if (email) seenEmail.set(email.toLowerCase(), r.line)
      if (nip) seenNip.set(nip, r.line)

      if (errors.length) invalid.push({ row: r.line, name: name || null, errors })
      else valid.push({ name, email: email || placeholderEmail(name), phone: whatsappNumber(phone || null), nip: nip || null, position_id: position.id, department_id: dept?.id ?? null })
    }
    return { valid, invalid }
  }

  /** Simpan semua peserta dengan role "peserta" dan satu kata sandi awal yang sama. */
  async import(rows, plainPassword) {
    // Satu hash untuk semua (bcrypt sengaja lambat; ratusan hash terpisah bisa memakan menit).
    const password = await hashPassword(plainPassword)
    const role = await this.db.role.findUnique({ where: { name: 'peserta' } })
    return this.prisma.transaction(async () => {
      const db = this.prisma.db
      const ids = []
      for (const r of rows) {
        const user = await db.user.create({ data: { ...r, password, is_active: true, email_verified_at: now() } })
        if (role) await db.roleUser.create({ data: { role_id: role.id, user_id: user.id } })
        ids.push(user.id)
      }
      await this.audit.log('users.imported', { type: Morph.User, id: ids[0] }, { new: { count: ids.length } })
      return ids.length
    })
  }
}
