// Lingkungan test (padanan phpunit.xml). Database terpisah: rapatku_js_test.
const path = require('node:path')
const os = require('node:os')

Object.assign(process.env, {
  APP_ENV: 'testing',
  APP_KEY: 'base64:2fl+Ktvkfl+Fuz4Qp/A75G2RTiWVA/ZoKZvp6fiiM10=',
  APP_URL: 'http://localhost:8000',
  BCRYPT_ROUNDS: '4',
  DATABASE_URL: process.env.TEST_DATABASE_URL || 'mysql://root@127.0.0.1:3306/rapatku_js_test',
  DB_POOL_SIZE: '5',
  DB_LOCK_WAIT_TIMEOUT: '10',
  FRONTEND_URL: 'http://localhost:5173',
  CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
  SESSION_DOMAIN: '',
  RAPATKU_INSTITUTION_NAME: 'Sekolah Uji',
  // Test lama menguji izin per role lewat login; mode "hanya Admin" diuji di meeting-link.test.js.
  ADMIN_ONLY_LOGIN: 'false',
  // Tanda tangan digital absen diuji tersendiri di meeting-link.test.js.
  ATTENDANCE_REQUIRE_SIGNATURE: 'false',
  RAPATKU_TIMEZONE: 'Asia/Jakarta',
  STORAGE_PATH: path.join(os.tmpdir(), `rapatku-test-storage-${process.pid}`),
})
