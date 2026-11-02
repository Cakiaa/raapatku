# 7. Endpoint API

Basis: `/api/v1` (origin yang sama dengan frontend). Format galat: `{ message, code, errors? }`.
Permintaan yang mengubah data wajib header `X-XSRF-TOKEN` (ambil cookie lewat `GET /sanctum/csrf-cookie`).

## 7.1 Publik — tautan rapat (tanpa login)

| Metode | Path | Keterangan |
|---|---|---|
| GET | `/public/meetings/:token` | Surat undangan: `letter` (kop, nomor, sifat, lampiran, salam, penanda tangan), `meeting`, `attendance_window`, `participants` (id, nama, jabatan, `needs_code`) |
| GET | `/public/meetings/:token/participants/:id` | Status peserta: konfirmasi, absen, `can_check_in`, `device_used_by_other`, batas konfirmasi |
| POST | `/public/meetings/:token/participants/:id/confirm` | `{ status: attending\|not_attending\|tentative, note?, code? }` |
| POST | `/public/meetings/:token/participants/:id/check-in` | `{ code? }` — absen mandiri; memasang cookie perangkat |
| GET | `/app-info` | Nama aplikasi & instansi |

Kode galat penting: 404 (tautan/peserta tidak dikenal, rapat draft), 409 (sudah absen, perangkat sudah dipakai, rapat dibatalkan),
422 (kode salah, di luar jendela absen, lewat batas konfirmasi), 429 (terlalu banyak kode salah).

## 7.2 Autentikasi

| Metode | Path | Keterangan |
|---|---|---|
| POST | `/auth/login` | Hanya Admin & jabatan di `LOGIN_ALLOWED_POSITIONS`; lainnya 422 |
| GET | `/auth/me` | Profil, peran, izin |
| POST | `/auth/logout` | |

## 7.3 Rapat & absensi (login)

| Metode | Path | Keterangan |
|---|---|---|
| GET/POST | `/meetings` | Daftar / buat (termasuk `letter_number`, `letter_nature`, `letter_attachment`) |
| GET/PUT/DELETE | `/meetings/:id` | Detail (Admin mendapat `share_url`, `share_path`, `letter_number_display`), ubah, hapus draft |
| GET | `/meetings/calendar`, `/meetings/conflicts` | Kalender, cek bentrok |
| POST | `/meetings/:id/status`, `/meetings/:id/cancel`, `/meetings/:id/participants` | Transisi status, batal, sinkron peserta |
| POST/GET/DELETE | `/meetings/:id/attachments[/:attachment]` | Lampiran |
| GET | `/meetings/:id/attendance` | Rekap & daftar absensi |
| GET | `/meetings/:id/attendance-sheet` | Data daftar hadir cetak (kop, rapat, baris urut jabatan, rekap, penanda tangan) |
| GET | `/meetings/:id/attendance/export?format=pdf\|xlsx` | Ekspor absensi (konfirmasi, jam hadir, cara absen, catatan) |
| POST | `/meetings/:id/attendance/:participant/correction` | Koreksi Admin (`status`, `reason`, `note`) |
| POST | `/meetings/:id/confirm`, `/meetings/:id/check-in` | Konfirmasi & absen untuk peserta yang login (pimpinan sekolah) |

## 7.4 Lainnya (login)

| Area | Endpoint |
|---|---|
| Pengguna | `GET/POST /users`, `GET/PUT/PATCH /users/:id`, `PATCH /users/:id/active`, `POST /users/:id/reset-password`, `GET /users/options`, `POST /users/guests` (tamu), `POST /users/import`, `GET /users/import-template` |
| Master | `GET/POST/PUT/DELETE /departments`, `/positions` |
| Notulensi | `GET /minutes`, `GET/POST /meetings/:id/minutes`, `PUT /minutes/:id`, `POST /minutes/:id/{submit,approve,request-revision,publish}`, `GET /minutes/:id/{revisions,export}` |
| Tindak lanjut | `GET/POST /follow-ups`, `PUT/DELETE /follow-ups/:task`, `POST /follow-ups/:task/evidence`, `GET /meetings/:id/decisions` |
| Laporan | `GET /reports/{meetings,attendance,follow-ups}`, `GET /reports/:type/export` |
| Akun | `GET /references`, `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`, `GET /dashboard`, `GET /audit-logs` |

## 7.5 Kiriman keluar — berkas notulensi ke API arsip

Bila `ARCHIVE_API_URL` diisi, RapatKu mengirim setiap notulensi yang diterbitkan ke URL tersebut (lihat [5.4](05-database.md#54-kirim-berkas-notulensi-ke-api)).
API penerima dibuat oleh aplikasi tujuan dan harus menerima:

```
POST <ARCHIVE_API_URL>
Authorization: Bearer <ARCHIVE_API_TOKEN>         (dihilangkan bila token kosong)
Idempotency-Key: rapatku-notulensi-<id>-v<versi>
Accept: application/json
Content-Type: multipart/form-data; boundary=...

file      berkas notulensi-<kode-rapat>.pdf (application/pdf) — atau .docx bila ARCHIVE_API_FORMAT=docx
metadata  JSON: kolom sama dengan backend-js/deploy/arsip-notulen.sql
          { sumber, sumber_id, kode_rapat, judul_rapat, kategori, agenda, waktu_mulai, waktu_selesai, zona_waktu,
            tempat, pimpinan_rapat, notulis, ringkasan_pembahasan, permasalahan, usulan, kesimpulan, catatan_kehadiran,
            keputusan: [{urutan, judul, uraian}], tindak_lanjut: [{judul, uraian, penanggung_jawab, tenggat, prioritas}],
            daftar_hadir: {hadir: [...], tidak_hadir: [...]}, jumlah_hadir, jumlah_peserta, versi,
            disetujui_oleh, disetujui_pada, diterbitkan_oleh, diterbitkan_pada }
```

- Waktu ditulis `yyyy-MM-dd HH:mm:ss` dalam `zona_waktu` rapat.
- Respons **2xx** = diterima. Status lain dicoba ulang, jadi API penerima sebaiknya menyimpan per `sumber` + `sumber_id`
  (atau `Idempotency-Key`) agar kiriman ulang tidak menggandakan data.
