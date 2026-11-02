import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service'
import { AuditLogger } from '../core/audit.service'
import { ValidationError } from '../core/http-errors'
import { RateLimiter } from '../core/rate-limiter'
import { now } from '../core/dates'
import { Morph } from '../enums'
import { canLogIn, loadUser, loginDeniedMessage } from '../core/guards'
import { verifyPassword } from './user.service'
import { isPlaceholderEmail } from './user-import.service'

export const MAX_ATTEMPTS = 5

const throttleKey = (email, ip) =>
  `login:${String(email).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')}|${ip}`

/** Login SPA berbasis sesi (cookie HttpOnly). Tidak ada token yang dikirim ke browser. */
@Injectable()
@Dependencies(PrismaService, AuditLogger)
export class AuthService {
  constructor(prisma, audit) {
    this.prisma = prisma
    this.audit = audit
  }

  async attemptLogin(req, email, password, remember) {
    const key = throttleKey(email, req.ip)
    if (RateLimiter.tooManyAttempts(key, MAX_ATTEMPTS)) {
      const seconds = RateLimiter.availableIn(key)
      throw ValidationError.withMessages({ email: `Terlalu banyak percobaan login. Coba lagi dalam ${seconds} detik.` }, 429)
    }

    // Akun impor tanpa email (alamat pengganti) tidak dipakai untuk login.
    const row = isPlaceholderEmail(email) ? null : await this.prisma.db.user.findFirst({ where: { email, deleted_at: null } })
    if (!row || !(await verifyPassword(password, row.password))) {
      RateLimiter.hit(key, 60)
      throw ValidationError.withMessages({ email: 'Email atau kata sandi tidak sesuai.' })
    }
    if (!row.is_active) {
      RateLimiter.hit(key, 60)
      throw ValidationError.withMessages({ email: 'Akun Anda dinonaktifkan. Hubungi Admin.' })
    }

    // Login dibatasi: Admin dan pimpinan sekolah (Kepala Sekolah / Waka); anggota lain memakai tautan rapat.
    const candidate = await loadUser(this.prisma.db, row.id)
    if (!canLogIn(candidate)) {
      RateLimiter.hit(key, 60)
      throw ValidationError.withMessages({ email: loginDeniedMessage() })
    }

    RateLimiter.clear(key)
    // Cegah session fixation.
    req.session.regenerate()
    req.session.login(row.id, remember)
    await this.prisma.db.user.update({ where: { id: row.id }, data: { last_login_at: now() } })
    const user = await loadUser(this.prisma.db, row.id)
    req.user = user
    await this.audit.log('auth.login', { type: Morph.User, id: user.id }, { userId: user.id })
    return user
  }

  async logout(req) {
    if (req.user) await this.audit.log('auth.logout', { type: Morph.User, id: req.user.id }, { userId: req.user.id })
    req.session.logout()
    req.session.invalidate()
    req.session.regenerateToken()
    req.user = null
  }
}
