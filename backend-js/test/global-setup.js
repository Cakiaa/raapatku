// Siapkan database test sekali per run: hapus semua tabel lalu terapkan migrasi Prisma.
const { execSync } = require('node:child_process')
const path = require('node:path')

module.exports = async () => {
  require('./env')
  process.env.DB_POOL_SIZE = '1' // satu koneksi: SET FOREIGN_KEY_CHECKS berlaku untuk DROP berikutnya
  const { PrismaService } = require('../src/core/prisma.service')
  const prisma = new PrismaService()
  const url = new URL(process.env.DATABASE_URL)
  const db = url.pathname.slice(1)
  if (!/test/.test(db)) throw new Error(`Menolak mereset database "${db}": nama database test harus mengandung "test".`)
  const tables = await prisma.client.$queryRawUnsafe(
    'SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()',
  )
  await prisma.client.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0')
  for (const { t } of tables) await prisma.client.$executeRawUnsafe(`DROP TABLE IF EXISTS \`${t}\``)
  await prisma.client.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1')
  await prisma.client.$disconnect()
  execSync('npx prisma migrate deploy', { cwd: path.join(__dirname, '..'), env: process.env, stdio: 'ignore' })
}
