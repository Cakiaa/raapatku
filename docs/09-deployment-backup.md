# 9. Deployment, Backup & Pemulihan

Contoh untuk Ubuntu/Debian dengan domain `rapat.smam1ta.sch.id`. Berkas pendukung ada di `backend-js/deploy/`.

## 9.1 Pemasangan pertama

```bash
sudo apt install nginx mysql-server supervisor certbot python3-certbot-nginx
# Node.js ≥ 22 (NodeSource / nvm)
sudo mkdir -p /var/www/rapatku /var/log/rapatku && sudo chown -R www-data: /var/www/rapatku /var/log/rapatku
# salin kode ke /var/www/rapatku (git clone / rsync)

cd /var/www/rapatku/backend-js
cp .env.example .env     # APP_ENV=production, APP_KEY, DATABASE_URL, FRONTEND_URL=https://rapat.smam1ta.sch.id,
                         # SESSION_SECURE_COOKIE=true, SESSION_DOMAIN= (kosong), data kop surat
./deploy/deploy.sh       # build backend & frontend, migrasi, sinkron izin, restart proses
node dist/cli.js rapatku:create-admin

sudo cp deploy/nginx-rapatku-js.conf /etc/nginx/sites-available/rapatku
sudo ln -s /etc/nginx/sites-available/rapatku /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d rapat.smam1ta.sch.id
sudo cp deploy/supervisor-rapatku-js.conf /etc/supervisor/conf.d/rapatku-js.conf && sudo supervisorctl reread && sudo supervisorctl update
sudo crontab -u www-data deploy/crontab.txt
```

Proses yang berjalan (supervisor): `rapatku-api` (API) dan `rapatku-scheduler` (status rapat, tutup absensi, pengingat, coba ulang salinan notulensi ke arsip).
Rilis berikutnya: `git pull && ./backend-js/deploy/deploy.sh`.

## 9.2 Backup

`deploy/backup.sh` (cron harian 01:30, lihat `deploy/crontab.txt`):
- `mysqldump --single-transaction` (dari `DATABASE_URL`) → `database.sql.gz`
- lampiran (`STORAGE_PATH`) → `storage.tar.gz`
- `.env` (berisi APP_KEY; terenkripsi GPG bila `BACKUP_GPG_RECIPIENT` diisi) + `SHA256SUMS`
- retensi 30 hari (`RETENTION_DAYS`), salin ke luar server bila `RCLONE_REMOTE` diisi (mis. `gdrive:rapatku-backup`)

Backup di mesin yang sama bukan backup — aktifkan rclone/NAS.

## 9.3 Pemulihan

```bash
sudo -u www-data ./backend-js/deploy/restore.sh /var/backups/rapatku/20261028-013000
```

Memverifikasi checksum, meminta konfirmasi `YA`, menghentikan API & penjadwal, mengimpor database dan lampiran, lalu
menyalakan kembali. **APP_KEY harus sama** dengan saat backup; jika berbeda, tautan rapat lama tidak berlaku.

## 9.4 Daftar periksa sebelum dipakai

- [ ] HTTPS aktif, `SESSION_SECURE_COOKIE=true`
- [ ] Kop surat (`RAPATKU_INSTITUTION_*`) dan kota terisi; penanda tangan berjabatan Kepala Sekolah ada
- [ ] Waka berjabatan *Wakil Kepala Sekolah*, berperan *Pimpinan*, punya email & kata sandi
- [ ] Backup harian berjalan dan tersalin ke luar server; uji `restore.sh` sekali
- [ ] Arsip sekolah (bila dipakai): jalankan `deploy/arsip-notulen.sql` di server arsip, isi `ARCHIVE_DATABASE_URL`, terbitkan satu notulensi lalu cek `archived_at`
- [ ] Kirim berkas ke API (bila dipakai): isi `ARCHIVE_API_URL` & `ARCHIVE_API_TOKEN`, terbitkan satu notulensi lalu cek `api_sent_at` / `api_send_error`
- [ ] Coba alur lengkap dari HP: buka tautan → kode → konfirmasi → absen
