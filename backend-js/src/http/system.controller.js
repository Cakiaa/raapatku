import { Bind, Controller, Dependencies } from '@nestjs/common'
import { config } from '../config'
import { Auth, Throttle } from '../core/guards'
import { AuthService } from '../services/auth.service'
import { validate } from '../core/validator'
import { presentUser } from './presenters'
import { Get, Post, RequestArg } from './routes'

/** Rute non-API & informasi publik. */
@Controller()
export class SystemController {
  // Backend ini hanya melayani API. Antarmuka pengguna ada di aplikasi React (frontend/).
  @Get('/')
  @Bind(RequestArg())
  root() {
    return { app: config.app.name, api: `${config.app.url}/api/v1`, frontend: config.rapatku.frontend_url }
  }

  /** Health check (padanan /up Laravel). */
  @Get('up')
  up() {
    return { status: 'up' }
  }

  /** Memasang cookie XSRF-TOKEN + sesi (dipanggil frontend sebelum login). Isi 204 seperti Sanctum. */
  @Get('sanctum/csrf-cookie', 204)
  @Bind(RequestArg())
  csrfCookie(req) {
    req.session.token()
  }

  /** Informasi publik minimal untuk halaman login (tanpa data sensitif). */
  @Get('api/v1/app-info')
  @Throttle('appInfo')
  appInfo() {
    return { data: { app_name: config.app.name, institution_name: config.rapatku.institution_name } }
  }
}

@Controller('api/v1/auth')
@Dependencies(AuthService)
export class AuthController {
  constructor(auth) {
    this.auth = auth
  }

  @Post('login')
  @Throttle('login')
  @Bind(RequestArg())
  async login(req) {
    const data = await validate(
      req.body,
      {
        email: ['required', 'string', 'email', 'max:255'],
        password: ['required', 'string', 'max:255'],
        remember: ['sometimes', 'boolean'],
      },
      { attributes: { email: 'email', password: 'kata sandi' } },
    )
    const remember = [true, 1, '1', 'true'].includes(data.remember)
    const user = await this.auth.attemptLogin(req, data.email, data.password, remember)
    return { message: 'Login berhasil.', data: presentUser(user, user) }
  }

  @Get('me')
  @Auth()
  @Bind(RequestArg())
  me(req) {
    return { data: presentUser(req.user, req.user) }
  }

  @Post('logout')
  @Auth()
  @Bind(RequestArg())
  async logout(req) {
    await this.auth.logout(req)
    return { message: 'Anda telah keluar.' }
  }
}

