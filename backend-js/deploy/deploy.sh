#!/usr/bin/env bash
# Rilis versi baru backend JS (jalankan dari /var/www/rapatku setelah git pull).
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== Backend (NestJS) =="
npm ci              # termasuk devDependencies (Babel, Prisma CLI) untuk build & migrasi
npm run build
npx prisma migrate deploy
node dist/cli.js db:seed --class=RolePermissionSeeder   # sinkron permission baru (idempoten)
npm prune --omit=dev
supervisorctl restart rapatku-api rapatku-scheduler

echo "== Frontend =="
cd ../frontend
npm ci
npm run build
echo "Rilis selesai."
