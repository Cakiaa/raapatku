/**
 * Konfigurasi aplikasi dari environment (.env). Padanan config/*.php di backend Laravel.
 * Dibaca ulang lewat reloadConfig() agar test dapat mengubah env per kasus.
 */

const str = (key, def = null) => {
  const v = process.env[key]
  return v === undefined || v === '' ? def : v
}
const int = (key, def) => {
  const v = Number.parseInt(process.env[key] ?? '', 10)
  return Number.isNaN(v) ? def : v
}
const bool = (key, def = false) => {
  const v = process.env[key]
  if (v === undefined || v === '') return def
  return ['1', 'true', 'on', 'yes', '(true)'].includes(String(v).toLowerCase())
}
const list = (value) => String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean)

function build() {
  const appName = str('APP_NAME', 'RapatKu')
  const frontendUrl = String(str('FRONTEND_URL', 'http://localhost:5173')).replace(/\/+$/, '')

  return {
    app: {
      name: appName,
      env: str('APP_ENV', 'production'),
      key: str('APP_KEY'),
      url: String(str('APP_URL', 'http://localhost:8000')).replace(/\/+$/, ''),
      port: int('PORT', 8000),
      // Kosong = default Node: dual-stack (IPv6 + IPv4) bila tersedia.
      host: str('HOST'),
      bcryptRounds: int('BCRYPT_ROUNDS', 12),
      trustedProxies: str('TRUSTED_PROXIES', '127.0.0.1'),
    },

    database: {
      url: str('DATABASE_URL', 'mysql://rapatku@127.0.0.1:3306/rapatku'),
      connectionLimit: int('DB_POOL_SIZE', 10),
    },

    session: {
      cookie: str('SESSION_COOKIE', `${slug(appName)}-session`),
      lifetimeMinutes: int('SESSION_LIFETIME', 120),
      rememberDays: int('SESSION_REMEMBER_DAYS', 30),
      domain: str('SESSION_DOMAIN'),
      secure: bool('SESSION_SECURE_COOKIE', false),
      httpOnly: bool('SESSION_HTTP_ONLY', true),
      sameSite: str('SESSION_SAME_SITE', 'lax'),
      path: str('SESSION_PATH', '/'),
    },

    cors: {
      origins: list(str('CORS_ALLOWED_ORIGINS', frontendUrl)),
    },


    // Salinan notulensi terbit ke database aplikasi arsip sekolah. URL kosong = fitur nonaktif.
    archive: {
      url: str('ARCHIVE_DATABASE_URL'),
      table: str('ARCHIVE_TABLE', 'notulen_rapat'),
      connectTimeoutMs: int('ARCHIVE_CONNECT_TIMEOUT', 5000),
    },

    // Berkas notulensi terbit (PDF/Word + metadata) dikirim ke API aplikasi lain. URL kosong = fitur nonaktif.
    // ARCHIVE_API_TYPE: generic (POST ke URL, token tetap) | arsip-berkas (login akun, unggah ke sub komponen).
    archiveApi: {
      url: str('ARCHIVE_API_URL'),
      type: String(str('ARCHIVE_API_TYPE', 'generic')).toLowerCase(),
      token: str('ARCHIVE_API_TOKEN'),
      username: str('ARCHIVE_API_USERNAME'),
      password: str('ARCHIVE_API_PASSWORD'),
      component: str('ARCHIVE_API_COMPONENT', 'Rapat'),
      subComponent: str('ARCHIVE_API_SUB_COMPONENT', 'Notulensi'),
      format: str('ARCHIVE_API_FORMAT', 'pdf'),
      timeoutMs: int('ARCHIVE_API_TIMEOUT', 15000),
    },

    storage: {
      // Disk privat untuk lampiran. Gunakan backend/storage/app/private agar berkas lama tetap terbaca.
      root: str('STORAGE_PATH', 'storage/app/private'),
    },

    rapatku: {
      institution_name: str('RAPATKU_INSTITUTION_NAME', 'Sekolah Contoh'),
      timezone: str('RAPATKU_TIMEZONE', 'Asia/Jakarta'),
      frontend_url: frontendUrl,
      // Kop & penomoran surat undangan / daftar hadir. Kosong = baris tidak ditampilkan.
      letter: {
        parent: str('RAPATKU_INSTITUTION_PARENT', ''),
        address: str('RAPATKU_INSTITUTION_ADDRESS', ''),
        phone: str('RAPATKU_INSTITUTION_PHONE', ''),
        email: str('RAPATKU_INSTITUTION_EMAIL', ''),
        website: str('RAPATKU_INSTITUTION_WEBSITE', ''),
        city: str('RAPATKU_INSTITUTION_CITY', ''),
        // {seq} urut per bulan dari kode rapat, {month_roman}, {month}, {year}
        number_format: str('LETTER_NUMBER_FORMAT', '{seq}/UND/{month_roman}/{year}'),
        // Penanda tangan: pengguna aktif dengan jabatan ini; bila tidak ada → pimpinan rapat.
        signer_position: str('LETTER_SIGNER_POSITION', 'Kepala Sekolah'),
      },
      // true = absen & konfirmasi lewat tautan rapat wajib kode verifikasi (NIP / 4 digit terakhir No. HP).
      attendance_code: bool('ATTENDANCE_REQUIRE_CODE', true),
      // true = absen mandiri lewat tautan rapat wajib tanda tangan digital (muncul di daftar hadir).
      attendance_signature: bool('ATTENDANCE_REQUIRE_SIGNATURE', true),
      // true = login dibatasi: hanya Admin dan pengguna berjabatan LOGIN_ALLOWED_POSITIONS.
      // Anggota lain memakai tautan undangan rapat (tanpa login).
      admin_only_login: bool('ADMIN_ONLY_LOGIN', true),
      login_positions: list(str('LOGIN_ALLOWED_POSITIONS', 'Kepala Sekolah,Wakil Kepala Sekolah')),
      invitation: {
        // Salam pada surat undangan (mis. "Assalamu'alaikum Warahmatullahi Wabarakatuh"). Kosong = tanpa salam.
        opening: str('INVITATION_OPENING', ''),
        closing: str('INVITATION_CLOSING', ''),
        allow_tentative: bool('INVITATION_ALLOW_TENTATIVE', true),
      },
      minute_templates: {
        umum: {
          label: 'Umum',
          discussion_summary: 'Pembukaan oleh pimpinan rapat.\n\nPembahasan agenda:\n1. \n2. \n',
          issues: '1. \n',
          proposals: '1. \n',
          conclusion: '',
        },
        rapat_guru: {
          label: 'Rapat Dewan Guru',
          discussion_summary:
            'Pembukaan dan pengarahan Kepala Sekolah.\n\nLaporan bidang:\n- Kurikulum: \n- Kesiswaan: \n- Sarana prasarana: \n- Humas: \n\nPembahasan:\n1. \n',
          issues: 'Kendala pembelajaran:\n1. \n\nKendala kesiswaan:\n1. \n',
          proposals: '1. \n',
          conclusion: '',
        },
        evaluasi: {
          label: 'Rapat Evaluasi',
          discussion_summary: 'Tujuan evaluasi:\n\nCapaian:\n1. \n\nYang belum tercapai:\n1. \n',
          issues: 'Akar masalah:\n1. \n',
          proposals: 'Rencana perbaikan:\n1. \n',
          conclusion: '',
        },
      },
      attachments: {
        max_kb: int('ATTACHMENT_MAX_KB', 10240),
        mimes: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'jpg', 'jpeg', 'png'],
      },
      meeting: {
        categories: {
          rapat_dinas: 'Rapat Dinas',
          rapat_guru: 'Rapat Dewan Guru',
          rapat_komite: 'Rapat Komite',
          koordinasi: 'Rapat Koordinasi',
          evaluasi: 'Rapat Evaluasi',
          lainnya: 'Lainnya',
        },
        platforms: ['Zoom', 'Google Meet', 'Microsoft Teams', 'Lainnya'],
        timezones: { 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT' },
        max_days_ahead: int('MEETING_MAX_DAYS_AHEAD', 365),
        default_attendance_open_before_minutes: 30,
        default_late_tolerance_minutes: 15,
      },
    },
  }
}

/** Str::slug versi sederhana (ASCII, huruf kecil, pemisah "-"). */
export function slug(value, separator = '-') {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/@/g, `${separator}at${separator}`)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, separator)
    .replace(new RegExp(`^\\${separator}+|\\${separator}+$`, 'g'), '')
}

export const config = build()

/** Bangun ulang konfigurasi dari process.env (dipakai test). */
export function reloadConfig() {
  const fresh = build()
  for (const key of Object.keys(config)) delete config[key]
  Object.assign(config, fresh)
  return config
}

export const isProduction = () => config.app.env === 'production'
export const isTesting = () => config.app.env === 'testing'
