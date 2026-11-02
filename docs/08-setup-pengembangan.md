# 8. Setup Pengembangan & Pengujian

## 8.1 Kebutuhan

Node.js ≥ 22.12, MySQL 8 (atau MariaDB 10.6+), Google Chrome (opsional, untuk cek cetak).

## 8.2 Menjalankan

```bash
# Backend — terminal 1
cd backend-js
npm install
cp .env.example .env
npm run key:generate                 # salin ke APP_KEY
# atur DATABASE_URL=mysql://user:pass@127.0.0.1:3306/rapatku_js
npx prisma migrate deploy
node -r ./babel-register.js src/cli.js db:seed          # role/izin + master data (+ data demo bila APP_ENV bukan production)
node -r ./babel-register.js src/cli.js rapatku:create-admin
npm run dev                                              # API :8000, muat ulang otomatis

# Penjadwal — terminal 2 (status rapat, tutup absensi, pengingat)
node -r ./babel-register.js src/cli.js schedule:work

# Frontend — terminal 3
cd frontend && npm install && npm run dev                # http://localhost:5173 dan http://<IP-LAN>:5173
```

Vite meneruskan `/api` dan `/sanctum` ke `127.0.0.1:8000` (`frontend/vite.config.js`), jadi `VITE_API_BASE_URL` dibiarkan kosong
dan `SESSION_DOMAIN` kosong. Untuk mencoba dari HP, buka aplikasi lewat `http://<IP-LAN>:5173` lalu salin tautan rapat dari sana.

## 8.3 Pengaturan penting (`backend-js/.env`)

| Variabel | Fungsi |
|---|---|
| `APP_KEY` | Kunci enkripsi & tanda tangan tautan rapat — jangan diganti setelah tautan dibagikan |
| `ADMIN_ONLY_LOGIN`, `LOGIN_ALLOWED_POSITIONS` | Siapa yang boleh login |
| `ATTENDANCE_REQUIRE_CODE` | Wajib kode verifikasi saat absen/konfirmasi |
| `INVITATION_OPENING`, `INVITATION_CLOSING`, `INVITATION_ALLOW_TENTATIVE` | Salam surat, pilihan "belum pasti" |
| `RAPATKU_INSTITUTION_NAME`, `_PARENT`, `_ADDRESS`, `_PHONE`, `_EMAIL`, `_WEBSITE`, `_CITY` | Kop surat & daftar hadir |
| `LETTER_NUMBER_FORMAT` | Nomor surat otomatis: `{seq}`, `{month_roman}`, `{month}`, `{year}` |
| `LETTER_SIGNER_POSITION` | Jabatan penanda tangan surat & daftar hadir (default Kepala Sekolah) |
| `STORAGE_PATH`, `ATTACHMENT_MAX_KB` | Penyimpanan lampiran |

Tanda tangan & stempel digital opsional: `frontend/public/brand/ttd.png` dan `stempel.png` (PNG transparan).
Logo: `frontend/public/brand/` (emblem, logo horizontal/vertikal, favicon).

## 8.4 Pengujian

```bash
cd backend-js && npm test      # Jest + Supertest, MySQL sungguhan (database rapatku_js_test dibuat ulang otomatis)
cd frontend && npm test        # Vitest + Testing Library + MSW
cd frontend && npm run lint && npm run build
```

| Berkas test penting | Cakupan |
|---|---|
| `backend-js/test/meeting-link.test.js` | Login terbatas (Admin/Kepsek/Waka), satu Admin, tautan rapat, kode verifikasi & kunci, satu perangkat, RSVP, tamu, surat, daftar hadir, ekspor, persetujuan notulensi oleh Admin |
| `backend-js/test/attendance.test.js` | Jendela absen, jam server, absen ganda & bersamaan, terlambat, rapat batal, koreksi |
| `frontend/src/__tests__/meetingLink.test.jsx` | Halaman tautan rapat, daftar hadir cetak, kartu tautan Admin |

Test lama yang memeriksa izin per peran berjalan dengan `ADMIN_ONLY_LOGIN=false` (`backend-js/test/env.js`).

## 8.5 Struktur

```
rapatku/
├── backend-js/   API NestJS + Prisma (src/, prisma/, test/, deploy/)
├── frontend/     React SPA (src/, public/brand/)
├── docs/         dokumentasi ini
└── arsip/        dokumentasi lama (tar.gz)
```
