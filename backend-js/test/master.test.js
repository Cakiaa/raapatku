import bcrypt from 'bcryptjs'
import { Gate, hasPermission } from '../src/core/gate'
import { loadUser } from '../src/core/guards'
import { createUser, useApp } from './helpers'

const ctx = useApp()
const userWith = async (...roles) => loadUser(ctx.db, (await createUser({ roles }, ctx)).id)

describe('Role & permission (Feature/Authorization/RolePermissionTest)', () => {
  test('only admin can create meeting', async () => {
    const gate = ctx.app.get(Gate)
    const admin = await userWith('admin')
    expect(await gate.allows(admin, 'meetings.create')).toBe(true)
    expect(await gate.allows(admin, 'create')).toBe(true)
  })

  test.each(['pimpinan', 'notulis', 'peserta'])('%s cannot create meeting or send invitations', async (role) => {
    const gate = ctx.app.get(Gate)
    const user = await userWith(role)
    expect(await gate.allows(user, 'meetings.create')).toBe(false)
    expect(await gate.allows(user, 'create')).toBe(false)
    expect(await gate.allows(user, 'invitations.send')).toBe(false)
  })

  test('combined roles get union of permissions', async () => {
    const user = await userWith('peserta', 'admin')
    expect(hasPermission(user, 'meetings.create')).toBe(true)
    expect(hasPermission(user, 'attendance.checkin')).toBe(true)
  })

  test('only pimpinan can approve minutes', async () => {
    expect(hasPermission(await userWith('pimpinan'), 'minutes.approve')).toBe(true)
    expect(hasPermission(await userWith('notulis'), 'minutes.approve')).toBe(false)
    expect(hasPermission(await userWith('peserta'), 'minutes.approve')).toBe(false)
  })

  test('unknown permission is denied', async () => {
    expect(await ctx.app.get(Gate).allows(await userWith('admin'), 'nuclear.launch')).toBe(false)
  })

  test('dashboard is available for admin and pimpinan', async () => {
    await ctx.agent.actingAsRole('admin')
    const res = await ctx.agent.get('/api/v1/dashboard')
    expect(res.status).toBe(200)
    expect(res.body.data.stats).toBeDefined()
    await ctx.agent.actingAsRole('pimpinan')
    expect((await ctx.agent.get('/api/v1/dashboard')).status).toBe(200)
  })

  test.each(['notulis', 'peserta'])('dashboard is forbidden for %s', async (role) => {
    await ctx.agent.actingAsRole(role)
    const res = await ctx.agent.get('/api/v1/dashboard')
    expect(res.status).toBe(403)
    expect(res.body).toEqual({ message: 'Anda tidak memiliki akses untuk tindakan ini.', code: 'forbidden' })
  })

  test('references endpoint returns enum options', async () => {
    await ctx.agent.actingAsRole('peserta')
    const res = await ctx.agent.get('/api/v1/references')
    expect(res.status).toBe(200)
    expect(res.body.data.meeting_types[0].value).toBe('online')
    for (const key of ['meeting_categories', 'attendance_statuses']) expect(res.body.data[key]).toBeDefined()
  })
})

describe('Master data (Feature/Master/MasterDataTest)', () => {
  test('admin CRUD department', async () => {
    await ctx.agent.actingAsRole('admin')
    let res = await ctx.agent.post('/api/v1/departments', { code: 'kur', name: 'Kurikulum' })
    expect(res.status).toBe(201)
    expect(res.body.data.code).toBe('KUR')
    const id = res.body.data.id

    res = await ctx.agent.put(`/api/v1/departments/${id}`, { code: 'KUR', name: 'Bidang Kurikulum' })
    expect(res.status).toBe(200)
    expect(res.body.data.name).toBe('Bidang Kurikulum')

    res = await ctx.agent.post('/api/v1/departments', { code: 'KUR', name: 'Duplikat' })
    expect(res.status).toBe(422)
    expect(res.body.errors.code).toEqual(['The kode has already been taken.'])

    expect((await ctx.agent.delete(`/api/v1/departments/${id}`)).status).toBe(200)
    expect((await ctx.db.department.findUnique({ where: { id } })).deleted_at).not.toBeNull()
  })

  test('department in use cannot be deleted', async () => {
    await ctx.agent.actingAsRole('admin')
    const dept = await ctx.db.department.create({ data: { code: 'DEPX', name: 'Bidang X' } })
    await createUser({ department_id: dept.id }, ctx)
    const res = await ctx.agent.delete(`/api/v1/departments/${dept.id}`)
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('conflict')
  })

  test('positions sorted by level', async () => {
    await ctx.agent.actingAsRole('admin')
    await ctx.db.position.create({ data: { code: 'P1', name: 'Guru', level: 10 } })
    await ctx.db.position.create({ data: { code: 'P2', name: 'Kepala Sekolah', level: 1 } })
    expect((await ctx.agent.get('/api/v1/positions')).body.data[0].name).toBe('Kepala Sekolah')
  })

  test('non-admin can read but not modify master data', async () => {
    await ctx.agent.actingAsRole('peserta')
    expect((await ctx.agent.get('/api/v1/departments')).status).toBe(200)
    expect((await ctx.agent.post('/api/v1/departments', { code: 'X', name: 'X' })).status).toBe(403)
    expect((await ctx.agent.post('/api/v1/positions', { code: 'X', name: 'X', level: 1 })).status).toBe(403)
  })
})

describe('Manajemen pengguna (Feature/Master/UserManagementTest)', () => {
  test('admin can list and filter users', async () => {
    await ctx.agent.actingAsRole('admin')
    await createUser({ roles: ['peserta'], name: 'Siti Guru' }, ctx)
    await createUser({ roles: ['pimpinan'], name: 'Budi Kepala' }, ctx)
    await createUser({ roles: ['peserta'], name: 'Nonaktif', is_active: false }, ctx)

    let res = await ctx.agent.get('/api/v1/users?q=Siti')
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].name).toBe('Siti Guru')
    expect((await ctx.agent.get('/api/v1/users?role=pimpinan')).body.data).toHaveLength(1)
    expect((await ctx.agent.get('/api/v1/users?status=inactive')).body.data[0].name).toBe('Nonaktif')
    res = await ctx.agent.get('/api/v1/users')
    expect(res.body.meta).toEqual(expect.objectContaining({ total: 4, current_page: 1 }))
    expect(res.body.links).toBeDefined()
  })

  test('admin creates user with roles and normalized phone', async () => {
    await ctx.agent.actingAsRole('admin')
    const dept = await ctx.db.department.create({ data: { code: 'DEPY', name: 'Bidang Y' } })
    const res = await ctx.agent.post('/api/v1/users', {
      name: 'Dewi Lestari',
      email: 'dewi@sekolah.sch.id',
      phone: '0812-3456-7890',
      department_id: dept.id,
      password: 'rahasia123',
      roles: ['peserta', 'notulis'],
    })
    expect(res.status).toBe(201)
    expect(res.body.data.phone).toBe('6281234567890')
    expect(res.body.data.roles).toHaveLength(2)
    const user = await loadUser(ctx.db, res.body.data.id)
    expect(hasPermission(user, 'minutes.write')).toBe(true)
    expect(await ctx.db.auditLog.count({ where: { action: 'user.created' } })).toBe(1)
  })

  test('create user validation', async () => {
    await ctx.agent.actingAsRole('admin')
    await createUser({ email: 'ada@sekolah.sch.id' }, ctx)
    const res = await ctx.agent.post('/api/v1/users', {
      name: '',
      email: 'ada@sekolah.sch.id',
      phone: 'abc',
      password: 'pendek',
      roles: ['superuser'],
    })
    expect(res.status).toBe(422)
    expect(res.body.errors).toEqual({
      name: ['The nama field is required.'],
      email: ['The email has already been taken.'],
      phone: ['No. HP hanya boleh berisi angka, spasi, tanda + atau -.'],
      password: ['The kata sandi field must be at least 8 characters.', 'The kata sandi field must contain at least one number.'],
      'roles.0': ['The selected roles.0 is invalid.'],
    })
  })

  test('non-admin cannot manage users', async () => {
    await ctx.agent.actingAsRole('pimpinan')
    expect((await ctx.agent.get('/api/v1/users')).status).toBe(403)
    expect((await ctx.agent.post('/api/v1/users', {})).status).toBe(403)
  })

  test('admin cannot deactivate self or remove own admin role', async () => {
    const admin = await ctx.agent.actingAsRole('admin')
    let res = await ctx.agent.patch(`/api/v1/users/${admin.id}/active`, { is_active: false })
    expect(res.status).toBe(422)
    expect(res.body.message).toBe('Anda tidak dapat menonaktifkan akun sendiri.')
    res = await ctx.agent.put(`/api/v1/users/${admin.id}`, { roles: ['peserta'] })
    expect(res.status).toBe(422)
    expect(res.body.message).toBe('Anda tidak dapat mencabut role Admin dari akun sendiri.')
  })

  test('deactivation ends sessions', async () => {
    await ctx.agent.actingAsRole('admin')
    const guru = await createUser({ roles: ['peserta'] }, ctx)
    await ctx.db.session.create({ data: { id: 'x'.repeat(40), user_id: guru.id, payload: 'e30=', last_activity: 1 } })
    const res = await ctx.agent.patch(`/api/v1/users/${guru.id}/active`, { is_active: false })
    expect(res.status).toBe(200)
    expect(res.body.data.is_active).toBe(false)
    expect((await ctx.db.user.findUnique({ where: { id: guru.id } })).is_active).toBe(false)
    expect(await ctx.db.session.count({ where: { user_id: guru.id } })).toBe(0)
  })

  test('reset password returns temporary password once', async () => {
    await ctx.agent.actingAsRole('admin')
    const guru = await createUser({ roles: ['peserta'] }, ctx)
    const res = await ctx.agent.post(`/api/v1/users/${guru.id}/reset-password`)
    expect(res.status).toBe(200)
    const password = res.body.data.temporary_password
    expect(password).toHaveLength(12)
    const hash = (await ctx.db.user.findUnique({ where: { id: guru.id } })).password
    expect(hash.startsWith('$2y$')).toBe(true)
    expect(await bcrypt.compare(password, hash)).toBe(true)
  })

  test('user options only active and minimal', async () => {
    await ctx.agent.actingAsRole('admin')
    await createUser({ name: 'Aktif Satu' }, ctx)
    await createUser({ name: 'Aktif Tidak', is_active: false }, ctx)
    const res = await ctx.agent.get('/api/v1/users/options?q=Aktif')
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].phone).toBeUndefined()
    expect(res.body.data[0].has_whatsapp).toBe(true)
  })

  test('user options available to notulis but not peserta', async () => {
    await ctx.agent.actingAsRole('notulis')
    expect((await ctx.agent.get('/api/v1/users/options')).status).toBe(200)
    await ctx.agent.actingAsRole('peserta')
    expect((await ctx.agent.get('/api/v1/users/options')).status).toBe(403)
  })
})
