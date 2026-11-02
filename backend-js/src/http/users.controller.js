import { Bind, Controller, Dependencies, UseInterceptors } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service'
import { AuditLogger } from '../core/audit.service'
import { Auth, Can, hydrateUser, loadUser } from '../core/guards'
import { can } from '../core/gate'
import { ApiError, abortIf, abortUnless, forbidden } from '../core/http-errors'
import { exists, filled, isIntegerLike, password, regex, toInt, unique, validate } from '../core/validator'
import { paginate } from '../core/pagination'
import { now } from '../core/dates'
import { Morph, RoleName } from '../enums'
import { UserService } from '../services/user.service'
import { MAX_IMPORT_ROWS, UserImportService } from '../services/user-import.service'
import { MIME } from '../services/export.service'
import { sendDownload } from '../core/storage.service'
import { UploadedFileInterceptor } from './uploads'
import { presentDepartment, presentPosition, presentUser } from './presenters'
import { Delete, Get, Patch, Post, Put, RequestArg, ResponseArg, findOrFail, routeId } from './routes'

const ATTRIBUTES = {
  name: 'nama',
  phone: 'nomor WhatsApp',
  department_id: 'bidang',
  position_id: 'jabatan',
  password: 'kata sandi',
  roles: 'role',
}
const MESSAGES = { 'phone.regex': 'No. HP hanya boleh berisi angka, spasi, tanda + atau -.' }
const PHONE = regex(/^\+?[0-9\s-]{9,20}$/)

@Controller('api/v1/users')
@Dependencies(PrismaService, UserService, UserImportService)
export class UserController {
  constructor(prisma, users, importer) {
    this.prisma = prisma
    this.users = users
    this.importer = importer
  }

  get db() {
    return this.prisma.db
  }

  rules(ignoreId = null) {
    const db = this.db
    const free = (column) => unique(async (v) => !(await db.user.findFirst({ where: { [column]: v, ...(ignoreId ? { id: { not: ignoreId } } : {}) }, select: { id: true } })))
    const live = (model) => exists(async (v) => isIntegerLike(v) && Boolean(await db[model].findFirst({ where: { id: Number(v), deleted_at: null }, select: { id: true } })))
    return { free, live }
  }

  /** Template Excel impor peserta. */
  @Get('import-template')
  @Auth()
  @Can('users.manage')
  @Bind(RequestArg(), ResponseArg())
  async importTemplate(req, res) {
    const buffer = await this.importer.template()
    await req.persistSession?.()
    sendDownload(res, buffer, 'template-impor-peserta.xlsx', MIME.xlsx)
  }

  /**
   * Impor peserta dari Excel (.xlsx) atau CSV. Semua baris divalidasi dulu; bila ada yang salah,
   * tidak ada yang disimpan dan daftar baris bermasalah dikembalikan (422).
   */
  @Post('import', 201)
  @Auth()
  @Can('users.manage')
  @UseInterceptors(UploadedFileInterceptor)
  @Bind(RequestArg())
  async import(req) {
    const file = req.file
    const ext = String(file?.originalname?.split('.').pop() ?? '').toLowerCase()
    const isXlsx = file?.detectedExtension === 'xlsx'
    const isCsv = ['csv', 'txt'].includes(ext) && !file?.detectedExtension
    await validate(
      { file: file ?? null, password: req.body?.password ?? null, format: file ? (isXlsx || isCsv ? 'ok' : null) : 'ok' },
      {
        file: ['required', 'file', 'max:2048'],
        format: ['required'],
        password: ['required', 'string', password({ min: 8, letters: true, numbers: true })],
      },
      {
        attributes: { file: 'berkas', password: 'kata sandi awal' },
        messages: { 'format.required': 'Berkas harus Excel (.xlsx) atau CSV (.csv). Gunakan template impor.' },
      },
    )

    let parsed
    try {
      parsed = await this.importer.readFile(file)
    } catch {
      throw new ApiError(422, '', { body: { message: 'Berkas tidak dapat dibaca. Pastikan formatnya Excel (.xlsx) atau CSV.', code: 'import_invalid', rows: [] } })
    }
    const result = await this.importer.validate(parsed)
    if (result.headerError) {
      throw new ApiError(422, '', { body: { message: result.headerError, code: 'import_invalid', rows: [] } })
    }
    if (result.invalid.length) {
      throw new ApiError(422, '', {
        body: {
          message: `${result.invalid.length} baris perlu diperbaiki. Belum ada peserta yang diimpor.`,
          code: 'import_invalid',
          rows: result.invalid,
          valid_count: result.valid.length,
        },
      })
    }
    const created = await this.importer.import(result.valid, req.body.password)
    return { message: `${created} peserta berhasil diimpor.`, data: { created, max_rows: MAX_IMPORT_ROWS } }
  }

  /** Pilihan peserta untuk formulir rapat: pengguna aktif saja, data minimal. */
  @Get('options')
  @Auth()
  @Bind(RequestArg())
  async options(req) {
    const user = req.user
    abortUnless(can(user, 'participants.manage') || can(user, 'minutes.write') || can(user, 'followups.manage'), 403)
    const q = req.query
    await validate(q, { q: ['nullable', 'string', 'max:100'], ids: ['nullable', 'array'], 'ids.*': ['integer'], position_id: ['nullable', 'integer'] })
    const hasIds = filled(q.ids)
    const byPosition = filled(q.position_id)
    const users = await this.db.user.findMany({
      where: {
        is_active: true,
        deleted_at: null,
        ...(hasIds ? { id: { in: [].concat(q.ids).map(Number) } } : {}),
        ...(byPosition ? { position_id: toInt(q.position_id) } : {}),
        ...(filled(q.q) ? { OR: [{ name: { contains: q.q } }, { nip: { contains: q.q } }, { email: { contains: q.q } }] } : {}),
      },
      select: { id: true, name: true, email: true, phone: true, position: { select: { name: true } }, department: { select: { name: true } } },
      orderBy: { name: 'asc' },
      // Filter kategori menampilkan seluruh anggota kategori (untuk "pilih semua Guru").
      take: hasIds || byPosition ? 500 : 30,
    })
    return {
      data: users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        position: u.position?.name ?? null,
        department: u.department?.name ?? null,
        has_whatsapp: Boolean(u.phone),
      })),
    }
  }

  /** Tamu rapat (tanpa akun/email). Admin menambahkannya langsung dari formulir rapat. */
  @Post('guests', 201)
  @Auth()
  @Bind(RequestArg())
  async guest(req) {
    abortUnless(can(req.user, 'participants.manage'), 403)
    const data = await validate(
      req.body,
      { name: ['required', 'string', 'max:100'], organization: ['nullable', 'string', 'max:45'], phone: ['nullable', 'string', PHONE] },
      { attributes: { name: 'nama tamu', organization: 'instansi', phone: 'No. HP' }, messages: MESSAGES },
    )
    const user = await this.users.createGuest(data)
    return {
      message: `${user.name} ditambahkan sebagai tamu.`,
      data: { id: user.id, name: user.name, email: null, position: user.position?.name ?? 'Tamu', department: null, has_whatsapp: Boolean(user.phone) },
    }
  }

  @Get('')
  @Auth()
  @Can('users.manage')
  @Bind(RequestArg())
  async index(req) {
    const q = req.query
    await validate(q, {
      q: ['nullable', 'string', 'max:100'],
      role: ['nullable', 'string', 'max:30'],
      department_id: ['nullable', 'integer'],
      position_id: ['nullable', 'integer'],
      status: ['nullable', 'in:active,inactive'],
      per_page: ['nullable', 'integer', 'min:5', 'max:100'],
    })
    const where = {
      deleted_at: null,
      ...(filled(q.q) ? { OR: ['name', 'email', 'nip', 'phone'].map((c) => ({ [c]: { contains: q.q } })) } : {}),
      ...(filled(q.role) ? { roles: { some: { role: { name: q.role } } } } : {}),
      ...(filled(q.department_id) ? { department_id: toInt(q.department_id) } : {}),
      ...(filled(q.position_id) ? { position_id: toInt(q.position_id) } : {}),
      ...(q.status === 'active' ? { is_active: true } : q.status === 'inactive' ? { is_active: false } : {}),
    }
    const page = await paginate(
      this.db.user,
      {
        where,
        include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } }, department: true, position: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      },
      req,
      toInt(q.per_page, 15),
    )
    return {
      data: page.items.map((u) => presentUser(hydrateUser(u), req.user)),
      links: page.links,
      meta: page.meta,
    }
  }

  @Post('', 201)
  @Auth()
  @Can('users.manage')
  @Bind(RequestArg())
  async store(req) {
    const { free, live } = this.rules()
    const data = await validate(
      req.body,
      {
        name: ['required', 'string', 'max:150'],
        email: ['required', 'email', 'max:255', free('email')],
        nip: ['nullable', 'string', 'max:30', free('nip')],
        phone: ['nullable', 'string', PHONE],
        department_id: ['nullable', 'integer', live('department')],
        position_id: ['nullable', 'integer', live('position')],
        password: ['required', 'string', password({ min: 8, letters: true, numbers: true })],
        is_active: ['sometimes', 'boolean'],
        roles: ['required', 'array', 'min:1'],
        'roles.*': ['string', 'distinct', `in:${RoleName.values.join(',')}`],
      },
      { attributes: ATTRIBUTES, messages: MESSAGES },
    )
    const user = await this.users.create(data)
    return { data: presentUser(user, req.user), message: 'Pengguna berhasil ditambahkan.' }
  }

  @Get(':user')
  @Auth()
  @Can('users.manage')
  @Bind(RequestArg())
  async show(req) {
    const user = await this.findUser(req.params.user)
    return { data: presentUser(user, req.user) }
  }

  @Put(':user')
  @Auth()
  @Can('users.manage')
  @Bind(RequestArg())
  async update(req) {
    return this.doUpdate(req)
  }

  @Patch(':user')
  @Auth()
  @Can('users.manage')
  @Bind(RequestArg())
  async patch(req) {
    return this.doUpdate(req)
  }

  async doUpdate(req) {
    const user = await this.findUser(req.params.user)
    const { free, live } = this.rules(user.id)
    const data = await validate(
      req.body,
      {
        name: ['sometimes', 'required', 'string', 'max:150'],
        email: ['sometimes', 'required', 'email', 'max:255', free('email')],
        nip: ['nullable', 'string', 'max:30', free('nip')],
        phone: ['nullable', 'string', PHONE],
        department_id: ['nullable', 'integer', live('department')],
        position_id: ['nullable', 'integer', live('position')],
        password: ['nullable', 'string', password({ min: 8, letters: true, numbers: true })],
        is_active: ['sometimes', 'boolean'],
        roles: ['sometimes', 'array', 'min:1'],
        'roles.*': ['string', 'distinct', `in:${RoleName.values.join(',')}`],
      },
      { attributes: ATTRIBUTES, messages: MESSAGES },
    )
    const saved = await this.users.update(user, data, req.user)
    return { data: presentUser(saved, req.user), message: 'Data pengguna disimpan.' }
  }

  @Patch(':user/active')
  @Auth()
  @Can('users.manage')
  @Bind(RequestArg())
  async setActive(req) {
    const user = await this.findUser(req.params.user)
    const data = await validate(req.body, { is_active: ['required', 'boolean'] })
    const active = [true, 1, '1'].includes(data.is_active)
    const saved = await this.users.setActive(user, active, req.user)
    return { data: presentUser(saved, req.user), message: active ? 'Pengguna diaktifkan.' : 'Pengguna dinonaktifkan dan sesinya diakhiri.' }
  }

  @Post(':user/reset-password')
  @Auth()
  @Can('users.manage')
  @Bind(RequestArg())
  async resetPassword(req) {
    const user = await this.findUser(req.params.user)
    return {
      message: 'Kata sandi sementara dibuat. Sampaikan kepada pengguna dan minta segera diganti.',
      data: { temporary_password: await this.users.resetPassword(user) },
    }
  }

  async findUser(id) {
    const user = await loadUser(this.db, routeId(id))
    abortIf(!user, 404)
    return user
  }
}

/** Bidang & jabatan memakai pola yang sama. */
function masterController({ model, param, attributes, rules, present, orderBy, labels }) {
  @Controller(`api/v1/${model === 'department' ? 'departments' : 'positions'}`)
  @Dependencies(PrismaService, AuditLogger)
  class MasterController {
    constructor(prisma, audit) {
      this.prisma = prisma
      this.audit = audit
    }

    get delegate() {
      return this.prisma.db[model]
    }

    ref(row) {
      return { type: model === 'department' ? Morph.Department : Morph.Position, id: row.id }
    }

    async validated(req, ignoreId = null) {
      if (!can(req.user, 'master.manage')) forbidden()
      const body = { ...req.body }
      if ('code' in body && body.code !== null) body.code = String(body.code).trim().toUpperCase()
      const free = unique(async (v) => !(await this.delegate.findFirst({ where: { code: v, ...(ignoreId ? { id: { not: ignoreId } } : {}) }, select: { id: true } })))
      return validate(body, { code: ['required', 'string', 'max:30', 'alpha_dash', free], ...rules }, { attributes })
    }

    pick(data) {
      const out = {}
      for (const key of ['code', 'name', 'description', 'level', 'is_active']) {
        if (!(key in data)) continue
        if (key === 'level') out.level = Number(data.level)
        else if (key === 'is_active') out.is_active = [true, 1, '1'].includes(data.is_active)
        else out[key] = data[key]
      }
      return out
    }

    @Get('')
    @Auth()
    @Bind(RequestArg())
    async index(req) {
      const activeOnly = ['1', 'true', 'on', 'yes'].includes(String(req.query.active_only ?? '').toLowerCase())
      const rows = await this.delegate.findMany({
        where: { deleted_at: null, ...(activeOnly ? { is_active: true } : {}) },
        include: { _count: { select: { users: { where: { deleted_at: null } } } } },
        orderBy,
      })
      return { data: rows.map(present) }
    }

    @Post('', 201)
    @Auth()
    @Can('master.manage')
    @Bind(RequestArg())
    async store(req) {
      const data = await this.validated(req)
      const row = await this.delegate.create({ data: this.pick(data) })
      await this.audit.log(`${model}.created`, this.ref(row), { new: labels.created(row) })
      return { data: present(row), message: labels.createdMessage }
    }

    @Put(`:${param}`)
    @Auth()
    @Can('master.manage')
    @Bind(RequestArg())
    async update(req) {
      return this.doUpdate(req)
    }

    @Patch(`:${param}`)
    @Auth()
    @Can('master.manage')
    @Bind(RequestArg())
    async patch(req) {
      return this.doUpdate(req)
    }

    async doUpdate(req) {
      const row = await findOrFail(this.delegate, req.params[param], { where: { deleted_at: null } })
      const data = await this.validated(req, row.id)
      const old = { code: row.code, name: row.name, is_active: row.is_active }
      const saved = await this.delegate.update({ where: { id: row.id }, data: this.pick(data) })
      await this.audit.log(`${model}.updated`, this.ref(saved), { old, new: { code: saved.code, name: saved.name, is_active: saved.is_active } })
      return { data: present(saved), message: labels.updatedMessage }
    }

    @Delete(`:${param}`)
    @Auth()
    @Can('master.manage')
    @Bind(RequestArg())
    async destroy(req) {
      const row = await findOrFail(this.delegate, req.params[param], { where: { deleted_at: null } })
      const inUse = await this.prisma.db.user.findFirst({ where: { [`${model}_id`]: row.id, deleted_at: null }, select: { id: true } })
      abortIf(Boolean(inUse), 409, labels.inUse)
      await this.delegate.update({ where: { id: row.id }, data: { deleted_at: now() } })
      await this.audit.log(`${model}.deleted`, this.ref(row))
      return { message: labels.deletedMessage }
    }
  }
  return MasterController
}

export const DepartmentController = masterController({
  model: 'department',
  param: 'department',
  attributes: { code: 'kode', name: 'nama', description: 'deskripsi' },
  rules: { name: ['required', 'string', 'max:150'], description: ['nullable', 'string', 'max:1000'], is_active: ['sometimes', 'boolean'] },
  present: presentDepartment,
  orderBy: [{ name: 'asc' }, { id: 'asc' }],
  labels: {
    created: (r) => ({ code: r.code, name: r.name }),
    createdMessage: 'Bidang ditambahkan.',
    updatedMessage: 'Bidang disimpan.',
    deletedMessage: 'Bidang dihapus.',
    inUse: 'Bidang masih dipakai pengguna. Pindahkan pengguna atau nonaktifkan bidang.',
  },
})

export const PositionController = masterController({
  model: 'position',
  param: 'position',
  attributes: { code: 'kode', name: 'nama', level: 'level' },
  rules: { name: ['required', 'string', 'max:150'], level: ['required', 'integer', 'min:1', 'max:999'], is_active: ['sometimes', 'boolean'] },
  present: presentPosition,
  orderBy: [{ level: 'asc' }, { name: 'asc' }, { id: 'asc' }],
  labels: {
    created: (r) => ({ code: r.code, name: r.name, level: r.level }),
    createdMessage: 'Jabatan ditambahkan.',
    updatedMessage: 'Jabatan disimpan.',
    deletedMessage: 'Jabatan dihapus.',
    inUse: 'Jabatan masih dipakai pengguna. Pindahkan pengguna atau nonaktifkan jabatan.',
  },
})
