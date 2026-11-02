# RapatKu — Backend (NestJS + Prisma)

API untuk RapatKu: rapat, tautan undangan publik + absen mandiri, surat & daftar hadir, notulensi, tindak lanjut, laporan.

| Lapisan | Teknologi |
|---|---|
| Runtime | Node.js ≥ 22.12, JavaScript (ES2022) ditranspilasi Babel (decorator NestJS) |
| HTTP | NestJS di atas Express 5 |
| Database | MySQL 8, Prisma 7 (driver adapter MariaDB) |
| Auth | Sesi cookie HttpOnly di tabel `sessions` + CSRF (`XSRF-TOKEN` / `X-XSRF-TOKEN`); login dibatasi Admin + jabatan pimpinan |
| Dokumen | pdfmake (PDF), ExcelJS (XLSX), docx (DOCX) |
| Test | Jest + Supertest, MySQL sungguhan |

## Menjalankan

```bash
npm install
cp .env.example .env
npm run key:generate          # salin ke APP_KEY (jangan diganti setelah tautan rapat dibagikan)
# atur DATABASE_URL, mis. mysql://rapatku:rahasia@127.0.0.1:3306/rapatku
npm run build
npm run migrate               # prisma migrate deploy
npm run seed                  # role/izin + master data (+ akun & rapat demo bila APP_ENV bukan production)

npm start                     # API di http://localhost:8000     (terminal 1)
npm run scheduler             # status rapat, tutup absensi, pengingat, tenggat (terminal 2)
```

Pengembangan tanpa build: `npm run dev` (memuat `src/` lewat `@babel/register`, restart otomatis).
Akun demo (non-produksi): `admin@rapatku.test` / `password`.

### Perintah CLI

```bash
node dist/cli.js rapatku:create-admin --name="Nama" --email=admin@sekolah.sch.id   # satu-satunya Admin
node dist/cli.js rapatku:reset-admin-password                                      # Admin lupa kata sandi
node dist/cli.js db:seed --class=RolePermissionSeeder                              # sinkron izin (idempoten)
node dist/cli.js rapatku:sync-meeting-statuses | rapatku:send-reminders | rapatku:notify-overdue-tasks
node dist/cli.js schedule:work
```

Pengaturan `.env` lengkap: [../docs/08-setup-pengembangan.md](../docs/08-setup-pengembangan.md).
Deployment & backup: [../docs/09-deployment-backup.md](../docs/09-deployment-backup.md).

## Struktur

```
src/
├── main.js, cli.js, bootstrap.js, app.module.js
├── config.js, permissions.js, enums.js       konfigurasi, peran/izin, enum + state machine
├── core/        prisma, sesi + CSRF, guard (login terbatas), gate/policy, validator, error API,
│                rate limiter, audit, notifikasi, storage, tanggal
├── services/    rapat, tautan rapat (HMAC), surat (nomor/kop/penanda tangan), absensi, notulensi,
│                laporan, dashboard, pengguna & impor, ekspor, tugas terjadwal
├── http/        controller per modul + presenter (bentuk JSON); meeting-link.controller.js = endpoint publik
└── database/    seeder
prisma/          schema.prisma + migrasi
test/            Jest (meeting-link.test.js = alur tautan rapat, absen, surat, daftar hadir)
deploy/          nginx (satu domain), supervisor, deploy.sh, backup.sh, restore.sh, crontab.txt
```

## Catatan

- Rate limiter disimpan di memori proses: jalankan **satu** proses API.
- Kolom polimorfik (`attachable_type`, `auditable_type`, `notifications.type`) berisi nama kelas
  (mis. `App\Models\Meeting`) — format warisan yang tetap dipakai agar data lama terbaca.
- Tabel warisan yang tidak lagi dipakai kode dijelaskan di [../docs/05-database.md](../docs/05-database.md).
