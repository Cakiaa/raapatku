# 3. Arsitektur

```mermaid
flowchart LR
  HP[HP anggota] -- /rapat/:token --> W
  AD[Browser Admin / pimpinan] --> W
  subgraph Server
    W[nginx: frontend/dist + proxy /api, /sanctum] --> API[backend-js NestJS :8000]
    API --> DB[(MySQL 8)]
    API --> FS[(storage/app/private: lampiran)]
    SCH[Penjadwal schedule:work] --> DB
  end
```

| Lapisan | Teknologi |
|---|---|
| Frontend | React 19, Vite 8, React Router 7, Tailwind CSS 4, TanStack Query 5, React Hook Form + Zod, Recharts, FullCalendar, qrcode.react |
| Backend | Node.js ≥ 22, NestJS (JavaScript + Babel), Prisma 7 (MySQL/MariaDB adapter), pdfmake, ExcelJS, docx |
| Database | MySQL 8 |

## 3.1 Prinsip

- **Satu origin**: frontend dan API dilayani dari domain yang sama (proxy Vite saat pengembangan, nginx di produksi).
  Tanpa CORS; cookie sesi host-only; tautan rapat otomatis memakai alamat yang sedang dibuka Admin.
- **Otorisasi di backend**: guard global (`core/guards.js`) + Gate/policy (`core/gate.js`). Peran di frontend hanya untuk tampilan.
- **Endpoint publik** hanya di `api/v1/public/meetings/:token` dan tidak pernah mengirim data pribadi (NIP, No. HP, email).
- **Waktu dari server**: semua absen memakai jam server; tampilan memakai zona instansi (`RAPATKU_TIMEZONE`).

## 3.2 Modul backend (`backend-js/src`)

| Bagian | Isi |
|---|---|
| `core/` | prisma, sesi + CSRF, guard (login dibatasi jabatan), gate, rate limiter, audit log, notifikasi, storage, validator |
| `http/` | controller REST; `meeting-link.controller.js` = tautan rapat publik; `attendance.controller.js` = absensi & daftar hadir |
| `services/meeting-link.service.js` | token tautan rapat `<id>-<HMAC-SHA256(APP_KEY)>` |
| `services/meeting-letter.js` | nomor surat, kop, penanda tangan (jabatan `LETTER_SIGNER_POSITION`) |
| `services/attendance.service.js` | jendela absen, konfirmasi, check-in atomik, koreksi, rekap |
| `services/scheduled-tasks.service.js` | status rapat otomatis, tutup absensi, pengingat notifikasi aplikasi, tugas terlambat |
| `cli.js` | `rapatku:create-admin`, `rapatku:reset-admin-password`, `db:seed`, `schedule:work`, `key:generate` |

## 3.3 Halaman frontend utama (`frontend/src/pages`)

| Rute | Halaman | Akses |
|---|---|---|
| `/rapat/:token` | `invitations/MeetingLinkPage` — surat undangan, konfirmasi, absen | Publik |
| `/login` | `auth/LoginPage` | Tamu |
| `/meetings/:id` | `meetings/MeetingDetailPage` (+ `ShareLinkCard`) | Admin / terlibat |
| `/meetings/:id/daftar-hadir` | `attendance/AttendanceSheetPage` — dokumen cetak tanpa sidebar | `attendance.view` |
| `/dashboard`, `/reports`, `/participants`, `/settings`, `/audit-logs`, … | modul administrasi | sesuai izin |
