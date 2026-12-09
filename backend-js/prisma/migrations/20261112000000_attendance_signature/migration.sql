-- Tanda tangan digital saat absen mandiri: garis vektor (path SVG "M x yL x y…", kanvas 400×150). Nullable: aman untuk data lama.
ALTER TABLE `meeting_attendances`
  ADD COLUMN `signature` TEXT NULL AFTER `user_agent`;
