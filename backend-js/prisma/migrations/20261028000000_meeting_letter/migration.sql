-- Data surat undangan per rapat (nomor surat, sifat, lampiran). Kolom baru, nullable / berdefault: aman untuk data lama.
ALTER TABLE `meetings`
  ADD COLUMN `letter_number` VARCHAR(100) NULL AFTER `notes`,
  ADD COLUMN `letter_nature` VARCHAR(20) NOT NULL DEFAULT 'biasa' AFTER `letter_number`,
  ADD COLUMN `letter_attachment` VARCHAR(100) NULL AFTER `letter_nature`;
