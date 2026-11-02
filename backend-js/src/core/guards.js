import { Injectable, Dependencies, SetMetadata } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { PrismaService } from './prisma.service'
import { ApiError } from './http-errors'
import { attempt } from './rate-limiter'
import { hasPermission } from './gate'
import { config } from '../config'

/**
 * Metadata rute (padanan middleware Laravel):
 *   @Auth()            → auth:sanctum + active + throttle:api
 *   @Can('x.y')        → can:x.y
 *   @Throttle('login') → throttle:<limiter>
 */
export const Auth = () => SetMetadata('rapatku:auth', true)
export const Can = (permission) => SetMetadata('rapatku:can', permission)
export const Throttle = (name) => SetMetadata('rapatku:throttle', name)

/** Muat pengguna beserta role & permission. null bila tidak ada / terhapus. */
export async function loadUser(db, id) {
  if (!id) return null
  const user = await db.user.findFirst({
    where: { id: Number(id), deleted_at: null },
    include: {
      roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
      department: true,
      position: true,
    },
  })
  return user ? hydrateUser(user) : null
}

/** Bentuk user untuk request: roles = daftar role, permissions = Set nama izin. */
export function hydrateUser(user) {
  const roles = (user.roles ?? []).map((ru) => ru.role ?? ru)
  const permissions = new Set(roles.flatMap((r) => (r.permissions ?? []).map((pr) => pr.permission?.name ?? pr.name)))
  return { ...user, roles, permissions }
}

export const hasRole = (user, ...names) => (user?.roles ?? []).some((r) => names.includes(r.name))

/** Login dibatasi (ADMIN_ONLY_LOGIN): Admin, atau jabatan pimpinan sekolah (Kepala Sekolah, Wakil Kepala Sekolah). */
export function canLogIn(user) {
  if (!config.rapatku.admin_only_login) return true
  if (hasRole(user, 'admin')) return true
  const position = String(user?.position?.name ?? '').trim().toLowerCase()
  return Boolean(position) && config.rapatku.login_positions.some((p) => p.trim().toLowerCase() === position)
}

export const loginDeniedMessage = () =>
  `Hanya Admin dan ${config.rapatku.login_positions.join(' / ')} yang dapat masuk. Anggota cukup membuka tautan undangan rapat dari Admin.`

@Injectable()
@Dependencies(Reflector, PrismaService)
export class RapatkuGuard {
  constructor(reflector, prisma) {
    this.reflector = reflector
    this.prisma = prisma
  }

  async canActivate(context) {
    const req = context.switchToHttp().getRequest()
    const meta = (key) => this.reflector.getAllAndOverride(key, [context.getHandler(), context.getClass()])

    // Pengguna sesi dimuat untuk semua rute.
    if (req.session && req.user === undefined) {
      req.user = await loadUser(this.prisma.db, req.session.userId)
    }

    const throttle = meta('rapatku:throttle')
    if (throttle && !meta('rapatku:auth')) this.throttle(throttle, req)

    if (meta('rapatku:auth')) {
      if (!req.user) {
        throw new ApiError(401, 'Sesi Anda telah berakhir. Silakan masuk kembali.', { code: 'unauthenticated' })
      }
      // EnsureUserIsActive: putus sesi pengguna yang dinonaktifkan Admin.
      if (!req.user.is_active) {
        req.session.logout()
        req.session.invalidate()
        throw new ApiError(401, '', { body: { message: 'Akun Anda dinonaktifkan. Hubungi Admin.', code: 'account_inactive' } })
      }
      // Sesi lama milik anggota yang tidak lagi boleh login (mis. jabatannya diubah) diputus.
      if (!canLogIn(req.user)) {
        req.session.logout()
        req.session.invalidate()
        throw new ApiError(401, '', { body: { message: loginDeniedMessage(), code: 'admin_only' } })
      }
      this.throttle('api', req)
      if (throttle) this.throttle(throttle, req)
    }

    const permission = meta('rapatku:can')
    if (permission && !hasPermission(req.user, permission)) {
      throw new ApiError(403, 'Anda tidak memiliki akses untuk tindakan ini.')
    }
    return true
  }

  throttle(name, req) {
    const result = attempt(name, req)
    if (!result.allowed) {
      throw new ApiError(429, 'Terlalu banyak permintaan. Coba lagi sebentar lagi.', { code: 'too_many_requests', retryAfter: result.retryAfter })
    }
  }
}
