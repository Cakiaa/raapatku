#!/usr/bin/env bash
# Backup harian RapatKu (backend JS): database MySQL + berkas lampiran + .env.
# Simpan salinan di luar server (rclone/NAS) — backup di mesin yang sama bukan backup.
# Jadwal: lihat crontab.txt.
set -euo pipefail

APP_DIR=${APP_DIR:-/var/www/rapatku/backend-js}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/rapatku}
RETENTION_DAYS=${RETENTION_DAYS:-30}
STAMP=$(date +%Y%m%d-%H%M%S)
TARGET="$BACKUP_DIR/$STAMP"

# Baca nilai dari .env tanpa mengekspor seluruh isinya.
env_get() { grep -E "^$1=" "$APP_DIR/.env" | tail -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
# DATABASE_URL=mysql://user:pass@host:port/db
DB_URL=$(env_get DATABASE_URL)
read -r DB_USER DB_PASS DB_HOST DB_PORT DB_NAME < <(python3 -c '
import sys, urllib.parse as u
p = u.urlparse(sys.argv[1])
print(u.unquote(p.username or "root"), u.unquote(p.password or "") or "-", p.hostname or "127.0.0.1", p.port or 3306, p.path.lstrip("/"))
' "$DB_URL")
[[ "$DB_PASS" == "-" ]] && DB_PASS=""
STORAGE=$(env_get STORAGE_PATH); STORAGE=${STORAGE:-storage/app/private}
[[ "$STORAGE" = /* ]] || STORAGE="$APP_DIR/$STORAGE"

mkdir -p "$TARGET"
chmod 700 "$BACKUP_DIR"

# 1. Database (konsisten tanpa mengunci tabel InnoDB).
MYSQL_PWD="$DB_PASS" mysqldump --single-transaction --quick --routines --triggers --set-gtid-purged=OFF \
  -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" | gzip -9 > "$TARGET/database.sql.gz"

# 2. Lampiran rapat & bukti tindak lanjut.
if [[ -d "$STORAGE" ]]; then tar -czf "$TARGET/storage.tar.gz" -C "$STORAGE" .; fi

# 3. .env berisi APP_KEY — tanpanya tautan rapat (tanda tangan HMAC) berubah. Enkripsi bila kunci GPG tersedia.
if [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
  gpg --batch --yes -r "$BACKUP_GPG_RECIPIENT" -o "$TARGET/env.gpg" -e "$APP_DIR/.env"
else
  cp "$APP_DIR/.env" "$TARGET/env" && chmod 600 "$TARGET/env"
fi

(cd "$TARGET" && sha256sum ./* > SHA256SUMS)
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime +"$RETENTION_DAYS" -exec rm -rf {} +
echo "[$(date -Iseconds)] backup selesai: $TARGET ($(du -sh "$TARGET" | cut -f1))"

# Salin ke luar server bila rclone dikonfigurasi, mis. RCLONE_REMOTE=gdrive:rapatku-backup
if [[ -n "${RCLONE_REMOTE:-}" ]]; then
  rclone copy "$TARGET" "$RCLONE_REMOTE/$STAMP"
fi
