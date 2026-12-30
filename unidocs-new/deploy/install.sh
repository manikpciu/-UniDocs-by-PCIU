#!/usr/bin/env bash
# Puts UniDocs on an Ubuntu 24.04 server with HTTPS. Run it again to update to the newest code.
#   sudo bash install.sh unidocs.example.com
# Set KEEP_CAMPUS_PHOTO=1 once the university has allowed the campus photo on a public site.
set -euo pipefail
HOST=${1:?Give the address of the site, for example: install.sh unidocs.example.com}
REPO=${UNIDOCS_REPO:-https://github.com/manikpciu/-UniDocs-by-PCIU.git}
NODE_LINE=v22
SRC=/opt/unidocs/repo
APP=$SRC/unidocs-new
DATA=/var/lib/unidocs
[[ $EUID == 0 ]] || { echo "Run this with sudo."; exit 1; }
[[ $HOST =~ ^[A-Za-z0-9.-]+$ ]] || { echo "That is not a site address: $HOST"; exit 1; }
step() { printf '\n== %s\n' "$1"; }

step "Memory"
if [[ -z $(swapon --noheadings --show) && ! -e /swapfile ]]; then
  if fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  else rm -f /swapfile; echo "No swap here, going on without it."; fi
fi

step "Programs"
export DEBIAN_FRONTEND=noninteractive
apt-get -o DPkg::Lock::Timeout=300 update -q
apt-get -o DPkg::Lock::Timeout=300 install -y -q mariadb-server caddy git curl ca-certificates xz-utils
if ! /opt/unidocs/node/bin/node -v 2>/dev/null | grep -q "^$NODE_LINE\."; then
  case $(uname -m) in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) echo "This processor is not supported."; exit 1 ;; esac
  tmp=$(mktemp -d); base=https://nodejs.org/dist/latest-$NODE_LINE.x
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/sums"
  file=$(awk '{print $2}' "$tmp/sums" | grep -- "-linux-$arch.tar.xz$")
  curl -fsSL "$base/$file" -o "$tmp/$file"
  (cd "$tmp" && grep -F " $file" sums | sha256sum -c -)
  rm -rf /opt/unidocs/node; mkdir -p /opt/unidocs/node
  tar -xJf "$tmp/$file" -C /opt/unidocs/node --strip-components=1
  rm -rf "$tmp"
fi
export PATH=/opt/unidocs/node/bin:$PATH

step "UniDocs"
id unidocs &>/dev/null || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin unidocs
install -d -o unidocs -g unidocs -m 750 "$DATA" "$DATA/uploads"
if [[ -d $SRC/.git ]]; then git -C "$SRC" fetch -q origin main && git -C "$SRC" reset -q --hard origin/main
else git clone -q --branch main "$REPO" "$SRC"; fi
[[ ${KEEP_CAMPUS_PHOTO:-0} == 1 ]] || rm -f "$APP/public/img/pciu-campus.jpg"
(cd "$APP" && npm ci --omit=dev --no-audit --no-fund --loglevel=error)

step "Database and settings"
systemctl enable --now mariadb
if [[ ! -s $APP/.env ]]; then
  pass=$(openssl rand -hex 24)
  mariadb <<SQL
CREATE DATABASE IF NOT EXISTS unidocs CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'unidocs'@'localhost';
ALTER USER 'unidocs'@'localhost' IDENTIFIED BY '$pass';
CREATE USER IF NOT EXISTS 'unidocs'@'127.0.0.1';
ALTER USER 'unidocs'@'127.0.0.1' IDENTIFIED BY '$pass';
GRANT ALL ON unidocs.* TO 'unidocs'@'localhost';
GRANT ALL ON unidocs.* TO 'unidocs'@'127.0.0.1';
SQL
  install -o unidocs -g unidocs -m 600 /dev/null "$APP/.env"
  cat > "$APP/.env" <<ENV
PORT=5000
APP_URL=https://$HOST
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=unidocs
DB_PASS=$pass
DB_NAME=unidocs
JWT_SECRET=$(openssl rand -hex 48)
UPLOAD_DIR=$DATA/uploads
EMAIL_USER=
EMAIL_PASS=
MAX_FILE_MB=20
ENV
fi

cat > /etc/systemd/system/unidocs.service <<UNIT
[Unit]
Description=UniDocs
After=network-online.target mariadb.service
Wants=network-online.target
[Service]
User=unidocs
WorkingDirectory=$APP
Environment=NODE_ENV=production
ExecStart=/opt/unidocs/node/bin/node server.js
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$DATA
[Install]
WantedBy=multi-user.target
UNIT

cat > /usr/local/bin/unidocs-setup <<SETUP
#!/usr/bin/env bash
# Asks for the Gmail account and makes the first admin, then restarts UniDocs.
[[ \$EUID == 0 ]] || exec sudo "\$0" "\$@"
cd "$APP" && runuser -u unidocs -- /opt/unidocs/node/bin/node scripts/setup.js && systemctl restart unidocs
SETUP
chmod 755 /usr/local/bin/unidocs-setup

cat > /etc/cron.daily/unidocs-backup <<'BACKUP'
#!/usr/bin/env bash
# Keeps the last 7 copies of the database on this server.
set -euo pipefail
umask 077
mkdir -p /var/backups/unidocs
mariadb-dump --single-transaction unidocs | gzip > "/var/backups/unidocs/unidocs-$(date +%F).sql.gz"
ls -1t /var/backups/unidocs/unidocs-*.sql.gz | tail -n +8 | xargs -r rm --
BACKUP
chmod 755 /etc/cron.daily/unidocs-backup

step "Web address"
cat > /etc/caddy/Caddyfile <<CADDY
$HOST {
	encode gzip
	reverse_proxy 127.0.0.1:5000
}
CADDY
systemctl daemon-reload
systemctl enable unidocs caddy
systemctl restart unidocs caddy
for _ in $(seq 30); do curl -fso /dev/null http://127.0.0.1:5000/ && ok=1 && break; sleep 1; done
[[ ${ok:-} ]] || { echo "UniDocs did not start. See why with: sudo journalctl -u unidocs -n 30"; exit 1; }
echo; echo "UniDocs is running at https://$HOST"
