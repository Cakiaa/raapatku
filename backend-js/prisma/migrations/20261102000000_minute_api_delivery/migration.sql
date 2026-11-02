-- Status pengiriman berkas notulensi ke API arsip (ARCHIVE_API_URL). Kolom baru, nullable / berdefault: aman untuk data lama.
ALTER TABLE `meeting_minutes`
  ADD COLUMN `api_sent_at` DATETIME(0) NULL AFTER `archive_error`,
  ADD COLUMN `api_send_attempts` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `api_sent_at`,
  ADD COLUMN `api_send_error` VARCHAR(500) NULL AFTER `api_send_attempts`;

CREATE INDEX `meeting_minutes_status_api_sent_at_index` ON `meeting_minutes`(`status`, `api_sent_at`);
