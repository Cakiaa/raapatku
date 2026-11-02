-- Status salinan notulensi ke database arsip sekolah. Kolom baru, nullable / berdefault: aman untuk data lama.
ALTER TABLE `meeting_minutes`
  ADD COLUMN `archived_at` DATETIME(0) NULL AFTER `updated_by`,
  ADD COLUMN `archive_attempts` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `archived_at`,
  ADD COLUMN `archive_error` VARCHAR(500) NULL AFTER `archive_attempts`;

CREATE INDEX `meeting_minutes_status_archived_at_index` ON `meeting_minutes`(`status`, `archived_at`);
