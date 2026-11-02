import 'reflect-metadata'
import 'dotenv/config'
import readline from 'node:readline'
import { NestFactory } from '@nestjs/core'
import { DateTime } from 'luxon'
import { config, reloadConfig } from './config'
import { DomainModule } from './app.module'
import { PrismaService } from './core/prisma.service'
import { generateAppKey } from './core/crypto'
import { now } from './core/dates'
import { password, unique, validate } from './core/validator'
import { ScheduledTasks } from './services/scheduled-tasks.service'
import { hashPassword } from './services/user.service'
import { SEEDERS, seedDatabase } from './database/seeders'

/**
 * Perintah CLI (padanan `php artisan`):
 *   node dist/cli.js rapatku:create-admin [--name=..] [--email=..]
 *   node dist/cli.js rapatku:reset-admin-password            (Admin lupa kata sandi)
 *   node dist/cli.js db:seed [--class=RolePermissionSeeder]
 *   node dist/cli.js schedule:work
 *   node dist/cli.js rapatku:sync-meeting-statuses | rapatku:send-reminders | rapatku:notify-overdue-tasks
 *   node dist/cli.js key:generate
 */
const [, , command, ...rest] = process.argv
/** --key=value, --key value, atau --flag (true). */
const options = {}
for (let i = 0; i < rest.length; i++) {
  if (!rest[i].startsWith('--')) continue
  const [k, ...v] = rest[i].slice(2).split('=')
  if (v.length) options[k] = v.join('=')
  else if (rest[i + 1] !== undefined && !rest[i + 1].startsWith('--')) options[k] = rest[++i]
  else options[k] = true
}

async function context() {
  reloadConfig()
  return NestFactory.createApplicationContext(DomainModule, { logger: ['error', 'warn'] })
}

function ask(question, { hidden = false } = {}) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  if (hidden) {
    rl._writeToOutput = (s) => rl.output.write(s.includes(question) ? s : '')
  }
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close()
      if (hidden) process.stdout.write('\n')
      resolve(answer.trim())
    }),
  )
}

const commands = {
  'key:generate': async () => {
    console.log(generateAppKey())
    console.log('Salin nilai di atas ke APP_KEY pada berkas .env. Gunakan APP_KEY backend Laravel bila memakai database yang sama.')
    return 0
  },

  /** Membuat akun Admin pertama di produksi (seeder demo tidak berjalan di produksi). */
  'rapatku:create-admin': async () => {
    const app = await context()
    const prisma = app.get(PrismaService)
    const text = (v) => (typeof v === 'string' ? v.trim() : '')
    let name = text(options.name)
    while (!name) name = await ask('Nama lengkap: ')
    let email = text(options.email)
    // Tanya ulang (bukan langsung gagal) bila email kosong, tidak valid, atau sudah dipakai.
    for (;;) {
      if (!email) email = await ask('Email: ')
      const problem = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ? `"${email}" bukan alamat email yang valid (contoh: admin@sekolah.sch.id).`
        : (await prisma.db.user.findFirst({ where: { email } }))
          ? `Email ${email} sudah dipakai akun lain.`
          : null
      if (!problem) break
      console.error(problem)
      email = ''
    }
    const plain = await ask('Kata sandi (huruf + angka): ', { hidden: true })
    try {
      await validate(
        { name, email, password: plain },
        {
          name: ['required', 'string', 'max:150'],
          email: ['required', 'email', 'max:255', unique(async (v) => !(await prisma.db.user.findFirst({ where: { email: v } })))],
          password: ['required', password({ min: 1, letters: true, numbers: true })],
        },
      )
    } catch (e) {
      for (const msg of Object.values(e.errors ?? {}).flat()) console.error(msg)
      await app.close()
      return 1
    }
    const role = await prisma.db.role.findUnique({ where: { name: 'admin' } })
    if (!role) {
      console.error('Role admin belum ada. Jalankan: npm run seed -- --class=RolePermissionSeeder')
      await app.close()
      return 1
    }
    const existing = await prisma.db.user.findFirst({ where: { deleted_at: null, roles: { some: { role_id: role.id } } } })
    if (existing) {
      console.error(`Hanya boleh ada satu Admin. Akun Admin sudah ada: ${existing.email}`)
      await app.close()
      return 1
    }
    const user = await prisma.db.user.create({
      data: { name, email, password: await hashPassword(plain), is_active: true, email_verified_at: now() },
    })
    await prisma.db.roleUser.create({ data: { role_id: role.id, user_id: user.id } })
    console.log(`Admin ${user.email} berhasil dibuat.`)
    await app.close()
    return 0
  },

  /** Pemulihan bila satu-satunya Admin lupa kata sandi. Dijalankan di server (akses shell = berwenang). */
  'rapatku:reset-admin-password': async () => {
    const app = await context()
    const prisma = app.get(PrismaService)
    const admin = await prisma.db.user.findFirst({
      where: { deleted_at: null, roles: { some: { role: { name: 'admin' } } } },
      orderBy: { id: 'asc' },
    })
    if (!admin) {
      console.error('Belum ada akun Admin. Jalankan: rapatku:create-admin')
      await app.close()
      return 1
    }
    console.log(`Admin: ${admin.name} <${admin.email}>`)
    const plain = typeof options.password === 'string' ? options.password : await ask('Kata sandi baru (min. 8, huruf + angka): ', { hidden: true })
    try {
      await validate({ password: plain }, { password: ['required', password({ min: 8, letters: true, numbers: true })] })
    } catch (e) {
      for (const msg of Object.values(e.errors ?? {}).flat()) console.error(msg)
      await app.close()
      return 1
    }
    await prisma.db.user.update({ where: { id: admin.id }, data: { password: await hashPassword(plain), is_active: true } })
    // Putus sesi lama agar hanya pemegang kata sandi baru yang masuk.
    await prisma.db.session.deleteMany({ where: { user_id: admin.id } })
    console.log('Kata sandi Admin diganti dan akun diaktifkan. Silakan login dengan kata sandi baru.')
    await app.close()
    return 0
  },

  'db:seed': async () => {
    const app = await context()
    const prisma = app.get(PrismaService)
    if (options.class) {
      const seeder = SEEDERS[options.class]
      if (!seeder) throw new Error(`Seeder tidak dikenal: ${options.class}`)
      await seeder(prisma)
    } else {
      await seedDatabase(prisma)
    }
    console.log('Seeding selesai.')
    await app.close()
    return 0
  },

  'rapatku:sync-meeting-statuses': async () => runTask('syncMeetingStatuses'),
  'rapatku:send-reminders': async () => runTask('sendReminders'),
  'rapatku:notify-overdue-tasks': async () => runTask('notifyOverdueTasks'),
  'rapatku:archive-minutes': async () => runTask('archiveMinutes'),
  'rapatku:send-minutes-api': async () => runTask('sendMinutesToApi'),

  /**
   * Penjadwal (padanan schedule:work):
   * - tiap menit: sinkron status rapat
   * - tiap 5 menit: pengingat rapat, coba ulang salinan notulensi ke arsip (database & API)
   * - harian 07:00 (zona instansi): tugas melewati tenggat
   */
  'schedule:work': async () => {
    const app = await context()
    const tasks = app.get(ScheduledTasks)
    const running = new Set()
    const run = async (name) => {
      if (running.has(name)) return // withoutOverlapping
      running.add(name)
      try {
        console.log(`[${new Date().toISOString()}] ${name}: ${await tasks[name]()}`)
      } catch (e) {
        console.error(`[${new Date().toISOString()}] ${name} gagal:`, e?.message ?? e)
      } finally {
        running.delete(name)
      }
    }
    let stopped = false
    const stop = () => {
      stopped = true
    }
    process.on('SIGTERM', stop)
    process.on('SIGINT', stop)
    console.log('Penjadwal berjalan. Ctrl+C untuk berhenti.')
    while (!stopped) {
      const t = new Date()
      const local = DateTime.fromJSDate(t).setZone(config.rapatku.timezone)
      run('syncMeetingStatuses')
      if (t.getUTCMinutes() % 5 === 0) run('sendReminders')
      if (t.getUTCMinutes() % 5 === 2) run('archiveMinutes')
      if (t.getUTCMinutes() % 5 === 3) run('sendMinutesToApi')
      if (local.hour === 7 && local.minute === 0) run('notifyOverdueTasks')
      const wait = 60_000 - (Date.now() % 60_000) + 50
      await new Promise((r) => setTimeout(r, wait))
    }
    await app.close()
    return 0
  },
}

async function runTask(method) {
  const app = await context()
  console.log(await app.get(ScheduledTasks)[method]())
  await app.close()
  return 0
}

const handler = commands[command]
if (!handler) {
  console.log(`Perintah tersedia:\n  ${Object.keys(commands).join('\n  ')}`)
  process.exit(command ? 1 : 0)
}
handler()
  .then((code) => process.exit(code ?? 0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
