import 'dotenv/config'
import { reloadConfig, config } from './config'
import { createApp } from './bootstrap'

async function main() {
  reloadConfig()
  if (!config.app.key) {
    console.error('APP_KEY belum diatur. Jalankan: npm run key:generate')
    process.exit(1)
  }
  const app = await createApp()
  if (config.app.host) await app.listen(config.app.port, config.app.host)
  else await app.listen(config.app.port)
  console.log(`RapatKu API berjalan di port ${config.app.port}${config.app.host ? ` (host ${config.app.host})` : ''}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
