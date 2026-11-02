import { createUser, useApp } from './helpers'

const ctx = useApp()

describe('Login (Feature/Auth/LoginTest)', () => {
  test('csrf cookie endpoint is available', async () => {
    const res = await ctx.agent.get('/sanctum/csrf-cookie')
    expect(res.status).toBe(204)
    expect(res.headers['set-cookie'].join(';')).toMatch(/XSRF-TOKEN=/)
  })

  test('user can login with valid credentials', async () => {
    const user = await createUser({ roles: ['admin'], email: 'admin@sekolah.test' }, ctx)
    const res = await ctx.agent.post('/api/v1/auth/login', { email: 'admin@sekolah.test', password: 'password' })

    expect(res.status).toBe(200)
    expect(res.body.data.email).toBe('admin@sekolah.test')
    expect(res.body.data.roles[0].name).toBe('admin')
    expect(res.body.data.permissions).toContain('meetings.create')
    // Tidak ada token yang dikirim ke browser — autentikasi lewat cookie sesi.
    expect(res.body.data.token).toBeUndefined()
    expect(res.headers['set-cookie'].join(';')).toMatch(/rapatku-session=.*HttpOnly/i)

    expect((await ctx.agent.get('/api/v1/auth/me')).body.data.id).toBe(user.id)
    expect((await ctx.db.user.findUnique({ where: { id: user.id } })).last_login_at).not.toBeNull()
    expect(await ctx.db.auditLog.count({ where: { action: 'auth.login', user_id: user.id } })).toBe(1)
  })

  test('login regenerates the session id (session fixation)', async () => {
    await createUser({ email: 'a@sekolah.test' }, ctx)
    await ctx.agent.get('/sanctum/csrf-cookie')
    const before = ctx.agent.cookies['rapatku-session']
    await ctx.agent.post('/api/v1/auth/login', { email: 'a@sekolah.test', password: 'password' })
    expect(ctx.agent.cookies['rapatku-session']).not.toBe(before)
    expect(await ctx.db.session.findUnique({ where: { id: before } })).toBeNull()
  })

  test('login fails with wrong password', async () => {
    await createUser({ email: 'guru@sekolah.test' }, ctx)
    const res = await ctx.agent.post('/api/v1/auth/login', { email: 'guru@sekolah.test', password: 'salah' })
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('validation_error')
    expect(res.body.errors.email).toEqual(['Email atau kata sandi tidak sesuai.'])
    expect((await ctx.agent.get('/api/v1/auth/me')).status).toBe(401)
  })

  test('login validates input', async () => {
    const res = await ctx.agent.post('/api/v1/auth/login', { email: 'bukan-email' })
    expect(res.status).toBe(422)
    expect(res.body.errors.email).toEqual(['The email field must be a valid email address.'])
    expect(res.body.errors.password).toEqual(['The kata sandi field is required.'])
  })

  test('inactive user cannot login', async () => {
    await createUser({ email: 'nonaktif@sekolah.test', is_active: false }, ctx)
    const res = await ctx.agent.post('/api/v1/auth/login', { email: 'nonaktif@sekolah.test', password: 'password' })
    expect(res.status).toBe(422)
    expect(res.body.errors.email).toEqual(['Akun Anda dinonaktifkan. Hubungi Admin.'])
  })

  test('login is rate limited after repeated failures', async () => {
    await createUser({ email: 'target@sekolah.test' }, ctx)
    for (let i = 0; i < 5; i++) {
      expect((await ctx.agent.post('/api/v1/auth/login', { email: 'target@sekolah.test', password: 'x' })).status).toBe(422)
    }
    const res = await ctx.agent.post('/api/v1/auth/login', { email: 'target@sekolah.test', password: 'password' })
    expect(res.status).toBe(429)
    expect(res.body.code).toBe('too_many_attempts')
    expect(res.body.message).toMatch(/^Terlalu banyak percobaan login\. Coba lagi dalam \d+ detik\.$/)
  })

  test('state-changing requests require the CSRF token', async () => {
    await createUser({ email: 'c@sekolah.test' }, ctx)
    const res = await ctx.agent.send('post', '/api/v1/auth/login', { email: 'c@sekolah.test', password: 'password' })
    expect(res.status).toBe(419)
    expect(res.body).toEqual({ message: 'Token keamanan kedaluwarsa. Muat ulang halaman.', code: 'csrf_mismatch' })
  })

  test('me requires authentication', async () => {
    const res = await ctx.agent.get('/api/v1/auth/me')
    expect(res.status).toBe(401)
    expect(res.body).toEqual({ message: 'Sesi Anda telah berakhir. Silakan masuk kembali.', code: 'unauthenticated' })
  })

  test('me returns profile, roles and permissions', async () => {
    await ctx.agent.actingAsRole('notulis')
    const res = await ctx.agent.get('/api/v1/auth/me')
    expect(res.status).toBe(200)
    expect(res.body.data.roles[0].name).toBe('notulis')
    expect(res.body.data.permissions).toContain('minutes.write')
    expect(res.body.data.permissions).not.toContain('meetings.create')
  })

  test('user can logout', async () => {
    await createUser({ roles: ['peserta'], email: 'peserta@sekolah.test' }, ctx)
    expect((await ctx.agent.post('/api/v1/auth/login', { email: 'peserta@sekolah.test', password: 'password' })).status).toBe(200)
    expect((await ctx.agent.post('/api/v1/auth/logout')).status).toBe(200)
    expect((await ctx.agent.get('/api/v1/auth/me')).status).toBe(401)
    expect(await ctx.db.auditLog.count({ where: { action: 'auth.logout' } })).toBe(1)
  })

  test('deactivated user session is terminated', async () => {
    const user = await ctx.agent.actingAsRole('peserta')
    await ctx.db.user.update({ where: { id: user.id }, data: { is_active: false } })
    const res = await ctx.agent.get('/api/v1/auth/me')
    expect(res.status).toBe(401)
    expect(res.body.code).toBe('account_inactive')
  })

  test('API responses carry security headers and no-store cache', async () => {
    const res = await ctx.agent.get('/api/v1/app-info')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['x-frame-options']).toBe('DENY')
    expect(res.headers['cache-control']).toBe('no-store, private')
    expect(res.body.data.institution_name).toBe('Sekolah Uji')
  })
})
