#!/usr/bin/env bash
# Pemulihan dari satu folder backup. Pemakaian: ./restore.sh /var/backups/rapatku/20261022-013000
set -euo pipefail
SRC=${1:?Folder backup wajib diisi}
APP_DIR=${APP_DIR:-/var/www/rapatku/backend-js}
(cd "$SRC" && sha256sum -c SHA256SUMS)

env_get() { grep -E "^$1=" "$APP_DIR/.env" | tail -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
read -r DB_USER DB_PASS DB_HOST DB_PORT DB_NAME < <(python3 -c '
import sys, urllib.parse as u
p = u.urlparse(sys.argv[1])
print(u.unquote(p.username or "root"), u.unquote(p.password or "") or "-", p.hostname or "127.0.0.1", p.port or 3306, p.path.lstrip("/"))
' "$(env_get DATABASE_URL)")
[[ "$DB_PASS" == "-" ]] && DB_PASS=""
STORAGE=$(env_get STORAGE_PATH); STORAGE=${STORAGE:-storage/app/private}
[[ "$STORAGE" = /* ]] || STORAGE="$APP_DIR/$STORAGE"

read -r -p "Database $DB_NAME akan DITIMPA. Lanjutkan? (ketik YA) " ok
[[ "$ok" == "YA" ]] || exit 1

supervisorctl stop rapatku-api rapatku-scheduler
gunzip -c "$SRC/database.sql.gz" | MYSQL_PWD="$DB_PASS" mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME"
if [[ -f "$SRC/storage.tar.gz" ]]; then mkdir -p "$STORAGE" && tar -xzf "$SRC/storage.tar.gz" -C "$STORAGE"; fi
supervisorctl start rapatku-api rapatku-scheduler
echo "Pemulihan selesai. Pastikan APP_KEY di .env sama dengan saat backup dibuat (tautan rapat bergantung padanya)."
