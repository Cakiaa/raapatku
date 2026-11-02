# 6. Status (State Machine)

Transisi diperiksa di service; transisi ilegal dijawab **409**. Enum di `backend-js/src/enums.js`.

## 6.1 Rapat — `meetings.status`

```mermaid
stateDiagram-v2
  [*] --> draft: Admin membuat
  draft --> scheduled: dijadwalkan (tautan undangan aktif)
  scheduled --> ongoing: waktu mulai (penjadwal)
  scheduled --> completed: ditutup Admin
  ongoing --> completed: waktu selesai / ditutup Admin
  draft --> cancelled
  scheduled --> cancelled: Admin + alasan
  ongoing --> cancelled: Admin + alasan
```

- Tautan rapat untuk rapat `draft` menjawab 404 ("belum diterbitkan").
- `cancelled`: tautan tetap terbuka dan menampilkan cap **DIBATALKAN** + alasan; konfirmasi & absen ditolak; peserta yang
  dapat login mendapat notifikasi aplikasi.
- Hanya `draft` yang dapat dihapus.

## 6.2 Konfirmasi — `meeting_participants.confirmation_status`

`pending` → `attending` / `not_attending` / `tentative` (bila `INVITATION_ALLOW_TENTATIVE=true`), dapat diubah sampai
`confirmation_deadline` (default: waktu mulai). Konfirmasi adalah **niat**, bukan bukti hadir.

## 6.3 Absensi — `meeting_attendances.status`

```mermaid
stateDiagram-v2
  [*] --> not_checked_in: baris dibuat untuk setiap peserta
  not_checked_in --> present: absen ≤ mulai + toleransi (jam server)
  not_checked_in --> late: absen > mulai + toleransi
  not_checked_in --> absent: absensi ditutup (penjadwal)
  not_checked_in --> excused: koreksi Admin + alasan
  not_checked_in --> sick: koreksi Admin + alasan
  present --> late: koreksi Admin
  late --> present: koreksi Admin
  absent --> excused: koreksi Admin
  absent --> sick: koreksi Admin
```

- Jendela absen: `attendance_open_at` (default 30 menit sebelum mulai) s.d. `attendance_close_at` (default selesai rapat).
- Absen kedua ditolak (409) lewat update bersyarat atomik.
- Koreksi menyimpan `corrected_by`, `corrected_at`, `correction_reason` dan menulis audit log.

## 6.4 Notulensi — `meeting_minutes.status`

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> pending_approval: diajukan
  pending_approval --> approved: pimpinan rapat / Admin
  pending_approval --> revision_required: pimpinan / Admin + catatan
  revision_required --> pending_approval: diajukan ulang
  approved --> revision_required
  approved --> published: Admin menerbitkan
```

Hanya `draft` dan `revision_required` yang dapat diedit; setiap perubahan status menyimpan versi di `meeting_minute_revisions`.

## 6.5 Tindak lanjut — `follow_up_tasks.status`

`open` → `in_progress` → `done` (progres 100 + bukti); `cancelled` oleh Admin; Admin dapat membuka kembali `done`.
"Terlambat" adalah kondisi turunan (belum selesai dan `due_date` < hari ini), bukan status tersimpan.
