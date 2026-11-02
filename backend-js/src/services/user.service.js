import bcrypt from 'bcryptjs'
import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service'
import { AuditLogger } from '../core/audit.service'
import { httpException } from '../core/http-errors'
import { now } from '../core/dates'
import { randomPassword } from '../core/crypto'
import { config } from '../config'
import { Morph } from '../enums'
import { hasRole, loadUser } from '../core/guards'
import { whatsappNumber } from './users/phone'
import { placeholderEmail } from './user-import.service'

/** Hash bcrypt berprefiks $2y$ (format PHP) agar tetap diterima backend Laravel pada database yang sama. */
export const hashPassword = async (plain) => (await bcrypt.hash(plain, config.app.bcryptRounds)).replace(/^\$2[ab]\$/, '$2y$')
export const verifyPassword = (plain, hash) => bcrypt.compare(String(plain), String(hash ?? '').replace(/^\$2y\$/, '$2b$'))

const USER_FIELDS = ['name', 'email', 'nip', 'phone', 'department_id', 'position_id', 'is_active']

@Injectable()
@Dependencies(PrismaService, AuditLogger)
export class UserService {
  constructor(prisma, audit) {
    this.prisma = prisma
    this.audit = audit
  }

  get db() {
    return this.prisma.db
  }

  ref(user) {
    return { type: Morph.User, id: user.id }
  }

  async create(data) {
    return this.prisma.transaction(async () => {
      const roles = data.roles
      if (roles.includes('admin')) await this.guardSingleAdmin()
      const attrs = this.pick(data)
      attrs.phone = whatsappNumber(data.phone ?? null)
      attrs.password = await hashPassword(data.password)
      attrs.email_verified_at = now()
      const user = await this.db.user.create({ data: attrs })
      await this.syncRoles(user.id, roles)
      await this.audit.log('user.created', this.ref(user), { new: { email: user.email, roles } })
      return loadUser(this.db, user.id)
    })
  }

  /** user = pengguna terhidrasi (punya roles). */
  async update(user, data, actor) {
    return this.prisma.transaction(async () => {
      const old = { roles: user.roles.map((r) => r.name), is_active: user.is_active }
      const attrs = this.pick(data)
      if ('phone' in data) attrs.phone = whatsappNumber(data.phone)
      const passwordChanged = Boolean(data.password)
      if (passwordChanged) attrs.password = await hashPassword(data.password)

      const roles = data.roles ?? null
      if (roles !== null) await this.guardAdminLockout(user, actor, !roles.includes('admin'))
      if (roles?.includes('admin') && !hasRole(user, 'admin')) await this.guardSingleAdmin()
      if ('is_active' in data && !toBoolean(data.is_active)) await this.guardDeactivation(user, actor)

      if (Object.keys(attrs).length) await this.db.user.update({ where: { id: user.id }, data: attrs })
      if (roles !== null) await this.syncRoles(user.id, roles)

      const fresh = await loadUser(this.db, user.id)
      await this.audit.log('user.updated', this.ref(fresh), {
        old,
        new: { roles: fresh.roles.map((r) => r.name), is_active: fresh.is_active, password_changed: passwordChanged },
      })
      return fresh
    })
  }

  async setActive(user, active, actor) {
    if (!active) await this.guardDeactivation(user, actor)
    await this.db.user.update({ where: { id: user.id }, data: { is_active: active } })
    if (!active) {
      // Putus semua sesi milik pengguna yang dinonaktifkan.
      await this.db.session.deleteMany({ where: { user_id: user.id } })
      await this.db.personalAccessToken.deleteMany({ where: { tokenable_type: Morph.User, tokenable_id: user.id } })
    }
    await this.audit.log(active ? 'user.activated' : 'user.deactivated', this.ref(user))
    return loadUser(this.db, user.id)
  }

  /**
   * Tamu rapat dari luar sekolah (komite, dinas, wali murid): akun peserta tanpa email & tanpa login,
   * berjabatan "Tamu" agar terpisah di daftar hadir. Instansi ditulis di belakang nama.
   */
  async createGuest(data) {
    return this.prisma.transaction(async () => {
      const position =
        (await this.db.position.findFirst({ where: { name: 'Tamu', deleted_at: null } })) ??
        (await this.db.position.create({ data: { name: 'Tamu', code: 'TAMU', level: 99, created_at: now(), updated_at: now() } }))
      const name = data.organization ? `${data.name} (${data.organization})` : data.name
      const user = await this.db.user.create({
        data: {
          name,
          email: placeholderEmail(data.name),
          phone: whatsappNumber(data.phone ?? null),
          nip: null,
          position_id: position.id,
          password: await hashPassword(randomPassword(24)),
          is_active: true,
          created_at: now(),
          updated_at: now(),
        },
      })
      await this.syncRoles(user.id, ['peserta'])
      await this.audit.log('user.guest_created', this.ref(user), { new: { name } })
      return loadUser(this.db, user.id)
    })
  }

  /** Membuat kata sandi sementara; ditampilkan sekali kepada Admin. */
  async resetPassword(user) {
    const temporary = randomPassword(12)
    await this.db.user.update({ where: { id: user.id }, data: { password: await hashPassword(temporary) } })
    await this.db.session.deleteMany({ where: { user_id: user.id } })
    await this.audit.log('user.password_reset', this.ref(user))
    return temporary
  }

  async syncRoles(userId, roleNames) {
    const roles = await this.db.role.findMany({ where: { name: { in: roleNames } }, select: { id: true } })
    const wanted = roles.map((r) => r.id)
    await this.db.roleUser.deleteMany({ where: { user_id: userId, role_id: { notIn: wanted.length ? wanted : [0] } } })
    const current = await this.db.roleUser.findMany({ where: { user_id: userId }, select: { role_id: true } })
    const missing = wanted.filter((id) => !current.some((c) => c.role_id === id))
    if (missing.length) await this.db.roleUser.createMany({ data: missing.map((role_id) => ({ role_id, user_id: userId })) })
  }

  pick(data) {
    const attrs = {}
    for (const key of USER_FIELDS) {
      if (!(key in data)) continue
      if (key === 'is_active') attrs[key] = toBoolean(data[key])
      else if (key === 'department_id' || key === 'position_id') attrs[key] = data[key] === null ? null : Number(data[key])
      else attrs[key] = data[key]
    }
    return attrs
  }

  async guardDeactivation(user, actor) {
    if (user.id === actor.id) throw httpException(422, 'Anda tidak dapat menonaktifkan akun sendiri.')
    if (hasRole(user, 'admin') && (await this.activeAdminCount()) <= 1) throw httpException(422, 'Minimal harus ada satu Admin aktif.')
  }

  async guardAdminLockout(user, actor, removingAdmin) {
    if (!removingAdmin || !hasRole(user, 'admin')) return
    if (user.id === actor.id) throw httpException(422, 'Anda tidak dapat mencabut role Admin dari akun sendiri.')
    if ((await this.activeAdminCount()) <= 1) throw httpException(422, 'Minimal harus ada satu Admin aktif.')
  }

  /** Aplikasi hanya punya satu akun Admin (satu-satunya yang dapat login). */
  async guardSingleAdmin() {
    if (await this.adminCount()) throw httpException(422, 'Hanya boleh ada satu Admin. Akun Admin sudah ada.')
  }

  adminCount() {
    return this.db.user.count({ where: { deleted_at: null, roles: { some: { role: { name: 'admin' } } } } })
  }

  activeAdminCount() {
    return this.db.user.count({ where: { is_active: true, deleted_at: null, roles: { some: { role: { name: 'admin' } } } } })
  }
}

export const toBoolean = (v) => v === true || v === 1 || v === '1' || v === 'true'
