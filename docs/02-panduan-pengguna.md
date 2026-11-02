# 2. Panduan Pengguna

## 2.1 Admin

**Masuk**: buka aplikasi lewat alamat jaringan/domain sekolah (bukan `localhost`) agar tautan yang disalin bisa dibuka HP anggota.

**Membuat rapat** — menu *Rapat* → *Buat rapat*:
1. Isi judul, jenis, agenda (satu butir per baris → tampil bernomor di surat), waktu, ruangan / tautan online.
2. Pilih pimpinan rapat, moderator, notulis (otomatis menjadi peserta wajib).
3. Pilih peserta: cari nama, atau filter kategori lalu *Pilih semua Guru*. Untuk orang luar sekolah: **Tambah tamu**
   (nama, instansi, No. HP opsional — No. HP dipakai sebagai kode absen tamu).
4. Bagian **Surat undangan**: nomor surat (kosong = otomatis), sifat, lampiran.
5. *Simpan & jadwalkan*.

**Membagikan undangan** — di halaman detail rapat, kartu *Tautan undangan rapat*:
| Tombol | Fungsi |
|---|---|
| Tampilkan QR absen | QR besar untuk proyektor/layar penuh di ruang rapat |
| Salin tautan / Salin pesan | Pesan undangan resmi siap tempel ke grup WhatsApp |
| Bagikan ke WhatsApp | Membuka WhatsApp dengan pesan terisi |
| Salin pengingat | Pesan pengingat singkat menjelang rapat |
| Cetak undangan | Surat undangan A4 (dialog cetak / simpan PDF) |
| Cetak daftar hadir | Daftar hadir A4; centang *Formulir kosong* untuk tanda tangan basah |

**Selama & sesudah rapat**:
- Tab *Peserta*: rencana hadir & status absen tiap orang. Tab *Absensi*: rekap, koreksi status (wajib alasan, tercatat di audit log),
  ekspor PDF/Excel.
- *Notulensi*: tulis/periksa, setujui (Admin dapat menyetujui atas nama pimpinan), terbitkan; *Tindak lanjut*: tugas & bukti.

**Pengguna**: tambah/ubah/impor pengguna; atur **Jabatan** (Kepala Sekolah / Wakil Kepala Sekolah dapat login) dan peran
(*Pimpinan* untuk dashboard, laporan, dan persetujuan notulensi); reset kata sandi.

**Lupa kata sandi Admin**: di server jalankan `node dist/cli.js rapatku:reset-admin-password` (folder `backend-js`).

## 2.2 Kepala Sekolah & Wakil Kepala Sekolah

Masuk dengan email & kata sandi dari Admin. Dengan peran *Pimpinan*: dashboard, rapat yang Anda pimpin/ikuti, absensi,
persetujuan notulensi rapat yang Anda pimpin, laporan. Absen rapat tetap bisa lewat tautan rapat seperti anggota lain.

## 2.3 Anggota (guru, karyawan, tamu)

1. Buka tautan dari Admin atau pindai QR di ruang rapat.
2. Baca surat undangan; *Simpan ke kalender* bila perlu.
3. Pilih **nama Anda**, isi **kode verifikasi**: NIP/nomor induk, atau 4 digit terakhir No. HP yang terdaftar.
4. Sebelum rapat: pilih *Akan hadir* / *Tidak dapat hadir* / *Belum pasti* (catatan opsional).
5. Saat rapat (absen dibuka 30 menit sebelum mulai): tekan **Absen sekarang** dari **HP Anda sendiri**.
   Setelah batas toleransi tercatat *terlambat*.

Masalah umum:
| Pesan | Penyebab / solusi |
|---|---|
| Kode verifikasi salah | Gunakan NIP/nomor induk atau 4 digit terakhir No. HP; hubungi Admin bila data belum benar |
| Terlalu banyak kode salah | Tunggu 10 menit atau minta Admin mencatat kehadiran |
| Perangkat ini sudah dipakai absen atas nama … | Satu HP hanya untuk satu nama — gunakan HP sendiri |
| Absensi belum dibuka / sudah ditutup | Absen hanya di dalam jendela waktu rapat; hubungi Admin bila Anda hadir |
