# 4. Akses, Peran & Keamanan

## 4.1 Siapa yang dapat login

Diatur di `backend-js/.env`:

```
ADMIN_ONLY_LOGIN=true
LOGIN_ALLOWED_POSITIONS=Kepala Sekolah,Wakil Kepala Sekolah
```

- Boleh login: pengguna berperan **admin**, atau pengguna yang **jabatannya** ada di `LOGIN_ALLOWED_POSITIONS`.
- Pengguna lain ditolak saat login, dan sesi lamanya diputus (mis. jabatan diubah) — `canLogIn()` di `core/guards.js`.
- **Hanya satu Admin**: menambah/menjadikan Admin kedua ditolak (`UserService.guardSingleAdmin`, juga `rapatku:create-admin`).
- `ADMIN_ONLY_LOGIN=false` mengembalikan perilaku lama (semua peran dapat login) — dipakai test lama.

## 4.2 Peran & izin

Sumber: `backend-js/src/permissions.js` (disinkronkan ke database oleh `db:seed --class=RolePermissionSeeder`).

| Izin (ringkas) | admin | pimpinan | notulis | peserta |
|---|:-:|:-:|:-:|:-:|
| Dashboard, laporan | ✓ | ✓ | | |
| Kelola rapat, peserta, bagikan tautan (`invitations.send`) | ✓ | | | |
| Lihat absensi | ✓ | ✓ (rapat terkait) | | |
| Koreksi absensi | ✓ | | | |
| Tulis notulensi | ✓ | | ✓ | |
| Setujui notulensi | ✓¹ | ✓ (pimpinan rapat) | | |
| Terbitkan notulensi, kelola tindak lanjut | ✓ | | | |
| Pengguna, master data, audit log | ✓ | | | |

¹ Admin menyetujui atas nama pimpinan saat login dibatasi (`canApproveMinute`).

## 4.3 Tautan rapat publik

| Ancaman | Pengaman |
|---|---|
| Menebak tautan rapat lain | Token = id + HMAC-SHA256 (APP_KEY), dibandingkan waktu-konstan; rapat draft → 404 |
| Absen atas nama orang lain | Kode verifikasi (NIP/nomor induk atau 4 digit No. HP); 10 kali salah → kunci 10 menit per peserta |
| Satu HP mengabsenkan banyak orang | Cookie perangkat bertanda tangan per rapat (`rapatku_absen_<id>`) |
| Kebocoran data pribadi | Respons publik hanya nama & jabatan; kode tidak pernah dikirim ke browser |
| Banjir permintaan | Limiter `meetingLink` (600/menit per token+IP, 1.200/menit per IP — sekolah sering satu IP NAT) |
| Manipulasi waktu absen | Waktu absen dari jam server; update bersyarat atomik mencegah absen ganda |

Matikan kode verifikasi hanya bila perlu: `ATTENDANCE_REQUIRE_CODE=false`.

## 4.4 Sesi & lainnya

- Sesi cookie HttpOnly di tabel `sessions` + token CSRF (`XSRF-TOKEN` / `X-XSRF-TOKEN`); ID sesi diganti saat login.
- Login: 5 percobaan gagal → jeda (per email + IP).
- Header keamanan & CSP di nginx; HTTPS wajib di produksi (`SESSION_SECURE_COOKIE=true`).
- Semua perubahan penting (rapat, peserta, koreksi absensi, pengguna, notulensi, login) tercatat di `audit_logs`.
- **APP_KEY** menandatangani tautan rapat: menggantinya membuat semua tautan lama tidak berlaku. Simpan di backup.
