# 5. Database

Skema: `backend-js/prisma/schema.prisma`; migrasi di `backend-js/prisma/migrations/` (`npx prisma migrate deploy`).
Semua waktu disimpan UTC; kolom `timezone` rapat dipakai untuk tampilan.

```mermaid
erDiagram
  positions ||--o{ users : jabatan
  departments ||--o{ users : bidang
  users ||--o{ role_user : ""
  roles ||--o{ role_user : ""
  roles ||--o{ permission_role : ""
  permissions ||--o{ permission_role : ""
  users ||--o{ meetings : "pimpinan / pembuat"
  meetings ||--o{ meeting_participants : peserta
  users ||--o{ meeting_participants : ""
  meeting_participants ||--o| meeting_attendances : absen
  meetings ||--o| meeting_minutes : notulensi
  meeting_minutes ||--o{ meeting_minute_revisions : versi
  meetings ||--o{ meeting_decisions : keputusan
  meetings ||--o{ follow_up_tasks : tindak_lanjut
  meetings ||--o{ meeting_attachments : lampiran
```

## 5.1 Tabel yang dipakai

| Tabel | Keterangan penting |
|---|---|
| `users` | `nip` & `phone` juga menjadi sumber **kode verifikasi absen**; tamu = jabatan "Tamu", email `…@tanpa-email.invalid` |
| `positions` | `level` menentukan urutan di daftar hadir; nama jabatan menentukan siapa boleh login & penanda tangan surat |
| `departments` | Bidang |
| `roles`, `permissions`, `role_user`, `permission_role` | Peran & izin (lihat dokumen 4) |
| `meetings` | Kode `RPT-YYYYMM-NNNN`; jendela absen `attendance_open_at`/`close_at`; toleransi terlambat; **`letter_number`, `letter_nature`, `letter_attachment`** (data surat, migrasi `20261028000000_meeting_letter`) |
| `meeting_participants` | Wajib/opsional, peran dalam rapat, **konfirmasi** (`confirmation_status`, `confirmation_note`) |
| `meeting_attendances` | Satu baris per peserta; `status`, `checked_in_at` (jam server), `method` (`qr` = tautan/QR rapat, `admin`, `account`), IP & user agent, koreksi |
| `meeting_minutes`, `meeting_minute_revisions`, `meeting_decisions` | Notulensi & riwayat versi (`archived_at`, `archive_attempts`, `archive_error`: status salinan ke arsip sekolah, lihat 5.3; `api_sent_at`, `api_send_attempts`, `api_send_error`: status kiriman berkas ke API, lihat 5.4) |
| `follow_up_tasks`, `meeting_attachments` | Tindak lanjut & berkas (disimpan di `STORAGE_PATH`) |
| `notifications`, `audit_logs`, `sessions` | Notifikasi aplikasi, jejak audit, sesi login |

## 5.2 Tabel warisan (tidak dipakai kode)

`meeting_invitations`, `qr_checkin_tokens`, `whatsapp_message_logs`, `webhook_events`, `jobs`, `job_batches`, `failed_jobs`,
`cache`, `cache_locks`, `personal_access_tokens`, `password_reset_tokens` — sisa alur lama (undangan WhatsApp per peserta,
QR check-in dengan login, antrean). Dibiarkan agar data historis tetap ada; aman dihapus lewat migrasi baru bila tidak diperlukan.

## 5.3 Salinan ke database arsip sekolah

Notulensi yang **diterbitkan** disalin ke database aplikasi arsip sekolah lewat koneksi kedua (`ARCHIVE_DATABASE_URL`,
kosong = nonaktif). Tabel tujuan (default `notulen_rapat`, ganti lewat `ARCHIVE_TABLE`) dibuat sekali di server arsip
dengan `backend-js/deploy/arsip-notulen.sql`. Satu baris per notulensi (kunci unik `sumber` + `sumber_id`), berisi data rapat,
isi notulensi, keputusan, tindak lanjut, dan daftar hadir (JSON). Waktu ditulis dalam zona waktu rapat.

- Pengiriman berjalan di latar belakang setelah penerbitan; penerbitan **tidak pernah gagal** karena arsip.
- Gagal terhubung → `archive_error` dan `archive_attempts` dicatat, lalu penjadwal mencoba ulang tiap 5 menit
  (manual: `npm run cli rapatku:archive-minutes`). Berhasil → `archived_at` terisi.
- Kirim ulang aman (upsert). Notulensi yang sudah terbit tidak bisa diubah, jadi salinan tidak perlu disinkron ulang.

## 5.4 Kirim berkas notulensi ke API

Selain (atau sebagai ganti) salinan database di 5.3, notulensi yang **diterbitkan** dapat dikirim sebagai **berkas** ke API
aplikasi lain (`ARCHIVE_API_URL`, kosong = nonaktif). Format permintaan ada di [dokumen 7.5](07-api-endpoints.md#75-kiriman-keluar--berkas-notulensi-ke-api-arsip).

- Sama seperti 5.3: berjalan di latar belakang, penerbitan **tidak pernah gagal** karena API.
- Respons non-2xx, batas waktu (`ARCHIVE_API_TIMEOUT`), atau gagal terhubung → `api_send_error` dan `api_send_attempts` dicatat,
  penjadwal mencoba ulang tiap 5 menit (manual: `npm run cli rapatku:send-minutes-api`). Berhasil → `api_sent_at` terisi.
