# RapatKu — Manajemen Rapat SMA Muhammadiyah 1 Taman

Admin membuat rapat dan membagikan **satu tautan/QR undangan**. Anggota membukanya tanpa login untuk membaca
**surat undangan resmi**, mengonfirmasi kehadiran, dan **absen mandiri** dengan kode verifikasi. Admin mencetak surat undangan
dan **daftar hadir**, mengelola notulensi, tindak lanjut, dan laporan PDF/Excel.

| Lapisan | Teknologi |
|---|---|
| Frontend | React 19, Vite 8, React Router 7, Tailwind CSS 4, TanStack Query 5, React Hook Form + Zod 4, FullCalendar 6, Recharts 3, qrcode.react |
| Backend | Node.js ≥ 22, NestJS + Prisma 7 (JavaScript), MySQL 8, pdfmake, ExcelJS, docx — lihat [backend-js/README.md](backend-js/README.md) |

## Siapa melakukan apa

| Siapa | Yang dapat dilakukan |
|---|---|
| **Admin** (satu akun) | Pengguna, bidang, jabatan, tamu · buat/ubah/batalkan rapat · bagikan tautan/QR · cetak surat undangan & daftar hadir · koreksi absensi · setujui & terbitkan notulensi · tindak lanjut · laporan · audit log |
| **Kepala Sekolah & Wakil Kepala Sekolah** (boleh login; `LOGIN_ALLOWED_POSITIONS`) | Dashboard/beranda rapat terkait · setujui notulensi (peran *Pimpinan*) · laporan sesuai peran |
| **Anggota lain** (tidak login) | Buka tautan / pindai QR → pilih nama → kode verifikasi (NIP/nomor induk atau 4 digit No. HP) → konfirmasi → **Absen sekarang** (satu HP untuk satu nama) |

Tidak ada pengiriman WhatsApp otomatis; Admin membagikan tautan lewat *Salin pesan / Bagikan ke WhatsApp / Salin pengingat*.

## Menjalankan secara lokal

```bash
# Backend (terminal 1, MySQL 8)
cd backend-js && npm install && cp .env.example .env    # isi APP_KEY & DATABASE_URL
npx prisma migrate deploy && npm run dev                 # API di :8000
node -r ./babel-register.js src/cli.js schedule:work     # terminal 2: status rapat & tutup absensi

# Frontend (terminal 3)
cd frontend && npm install && npm run dev                # http://localhost:5173 dan http://<IP-LAN>:5173
```

Frontend meneruskan `/api` & `/sanctum` ke backend (proxy Vite; di produksi nginx). Agar HP anggota dapat membuka tautan/QR,
**buka aplikasi lewat IP jaringan atau domain sekolah** (bukan `localhost`) saat menyalin tautan.

Perintah server: `rapatku:create-admin` (satu-satunya Admin), `rapatku:reset-admin-password` (Admin lupa kata sandi).

## Dokumentasi

[docs/](docs/README.md) — alur, panduan pengguna, arsitektur, akses & keamanan, database, status, API, setup, deployment & backup.

## Kualitas

| Uji | Perintah |
|---|---|
| Backend (Jest + Supertest, MySQL sungguhan) | `cd backend-js && npm test` |
| Frontend (Vitest + Testing Library + MSW) | `cd frontend && npm test && npm run lint && npm run build` |
| CI | `.github/workflows/ci.yml` |

## Struktur

```
rapatku/
├── backend-js/  API NestJS + Prisma (src/, prisma/, test/, deploy/ — nginx, supervisor, backup/restore)
├── frontend/    React SPA (logo & tanda tangan di public/brand/)
├── docs/        dokumentasi
└── arsip/       dokumentasi lama (tar.gz)
```
