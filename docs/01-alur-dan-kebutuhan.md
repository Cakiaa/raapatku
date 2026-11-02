# 1. Alur & Kebutuhan

## 1.1 Masalah yang diselesaikan

- Undangan rapat sekolah tersebar lewat pesan grup tanpa format resmi dan tanpa catatan siapa yang akan hadir.
- Daftar hadir kertas sulit direkap; titip tanda tangan sulit dicegah.
- Notulensi, keputusan, dan tindak lanjut tidak terdokumentasi di satu tempat.

## 1.2 Pengguna

| Pengguna | Login? | Peran dalam sistem |
|---|---|---|
| **Admin** (satu akun) | Ya | Mengelola semua data, membuat rapat, membagikan tautan, mencetak dokumen |
| **Kepala Sekolah & Wakil Kepala Sekolah** | Ya (berdasarkan jabatan) | Memantau rapat, menyetujui notulensi (peran *Pimpinan*), laporan |
| **Anggota** (guru, karyawan, tamu) | Tidak | Membuka tautan rapat: baca undangan, konfirmasi, absen |

## 1.3 Alur rapat

```mermaid
sequenceDiagram
  actor A as Admin
  participant S as RapatKu
  actor P as Anggota (HP)
  A->>S: Buat rapat (draft) + pilih peserta / tamu
  A->>S: Jadwalkan
  S-->>A: Tautan + QR undangan (satu untuk semua)
  A->>P: Bagikan tautan (WhatsApp manual / grup) atau tampilkan QR
  P->>S: Buka tautan → surat undangan resmi
  P->>S: Pilih nama + kode verifikasi → konfirmasi rencana hadir
  Note over P,S: Hari rapat, jendela absen dibuka (default 30 menit sebelum mulai)
  P->>S: Absen sekarang (jam server; 1 HP = 1 nama)
  A->>S: Pantau tab Absensi, koreksi bila perlu (dengan alasan)
  A->>S: Cetak daftar hadir & surat undangan (PDF/A4)
  A->>S: Notulensi → disetujui pimpinan/Admin → terbit → tindak lanjut
```

## 1.4 Kebutuhan fungsional utama

1. **Satu tautan per rapat** bertanda tangan HMAC (`/rapat/<id>-<tanda tangan>`); tidak dapat ditebak, tidak perlu kolom database.
2. **Surat undangan resmi**: kop sekolah, nomor surat (otomatis atau isian), sifat, lampiran, perihal, salam, rincian acara,
   tanda tangan Kepala Sekolah; dapat dicetak / disimpan PDF.
3. **Konfirmasi kehadiran** (akan hadir / tidak / belum pasti) beserta catatan, sampai batas konfirmasi.
4. **Absen mandiri** dengan **kode verifikasi** (NIP/nomor induk atau 4 digit terakhir No. HP), terkunci 10 menit setelah 10 kali salah;
   satu perangkat hanya untuk satu nama per rapat; status *terlambat* setelah toleransi.
5. **Daftar hadir** siap cetak (terisi dari aplikasi, atau formulir kosong untuk tanda tangan basah).
6. **Tamu** dari luar sekolah ditambahkan langsung dari formulir rapat (jabatan "Tamu", tanpa akun).
7. Notulensi dengan persetujuan, keputusan, tindak lanjut beserta bukti, laporan PDF/Excel, audit log.

## 1.5 Batasan yang disadari

- Kunci "satu perangkat" memakai cookie; dapat dilewati dengan mode penyamaran. Kode verifikasi menjadi pengaman utama.
- Absen rapat online hanya menandakan peserta menyatakan hadir, bukan bukti mengikuti rapat penuh.
- Tidak ada pengiriman otomatis ke anggota (WhatsApp otomatis dihapus); Admin membagikan tautan & pengingat secara manual.
