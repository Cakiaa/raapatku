-- Tabel tujuan di database APLIKASI ARSIP SEKOLAH (bukan database RapatKu).
-- Jalankan sekali di server arsip, lalu isi ARCHIVE_DATABASE_URL di backend-js/.env.
-- Nama tabel bisa diganti lewat ARCHIVE_TABLE. Waktu ditulis dalam zona instansi (RAPATKU_TIMEZONE).
--
-- Contoh user khusus (cukup hak SELECT/INSERT/UPDATE pada tabel ini):
--   CREATE USER 'rapatku_arsip'@'%' IDENTIFIED BY '<password>';
--   GRANT SELECT, INSERT, UPDATE ON arsip_sekolah.notulen_rapat TO 'rapatku_arsip'@'%';

CREATE TABLE IF NOT EXISTS `notulen_rapat` (
  `id`                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sumber`             VARCHAR(30)  NOT NULL DEFAULT 'rapatku',
  `sumber_id`          BIGINT UNSIGNED NOT NULL COMMENT 'meeting_minutes.id di RapatKu',
  `kode_rapat`         VARCHAR(30)  NOT NULL,
  `judul_rapat`        VARCHAR(255) NOT NULL,
  `kategori`           VARCHAR(100) NOT NULL,
  `agenda`             TEXT         NOT NULL,
  `waktu_mulai`        DATETIME     NOT NULL,
  `waktu_selesai`      DATETIME     NOT NULL,
  `zona_waktu`         VARCHAR(64)  NOT NULL,
  `tempat`             VARCHAR(500) NULL,
  `pimpinan_rapat`     VARCHAR(255) NULL,
  `notulis`            VARCHAR(255) NULL,
  `ringkasan_pembahasan` LONGTEXT   NULL,
  `permasalahan`       LONGTEXT     NULL,
  `usulan`             LONGTEXT     NULL,
  `kesimpulan`         LONGTEXT     NULL,
  `catatan_kehadiran`  TEXT         NULL,
  `keputusan`          JSON         NOT NULL COMMENT '[{urutan, judul, uraian}]',
  `tindak_lanjut`      JSON         NOT NULL COMMENT '[{judul, uraian, penanggung_jawab, tenggat, prioritas}]',
  `daftar_hadir`       JSON         NOT NULL COMMENT '{hadir: [...], tidak_hadir: [...]}',
  `jumlah_hadir`       INT UNSIGNED NOT NULL DEFAULT 0,
  `jumlah_peserta`     INT UNSIGNED NOT NULL DEFAULT 0,
  `versi`              INT UNSIGNED NOT NULL,
  `disetujui_oleh`     VARCHAR(255) NULL,
  `disetujui_pada`     DATETIME     NULL,
  `diterbitkan_oleh`   VARCHAR(255) NULL,
  `diterbitkan_pada`   DATETIME     NOT NULL,
  `dibuat_pada`        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `diperbarui_pada`    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `notulen_rapat_sumber_unique` (`sumber`, `sumber_id`),
  KEY `notulen_rapat_waktu_mulai_index` (`waktu_mulai`),
  KEY `notulen_rapat_kode_rapat_index` (`kode_rapat`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
