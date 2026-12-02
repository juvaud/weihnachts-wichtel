#!/usr/bin/env bash
# SQLite backup, keeps 30 days. Runs before every deploy and daily via cron:
#   0 3 * * * /opt/weihnachts-wichtel/current/deploy/backup.sh
set -euo pipefail
DB=${DATABASE_PATH:-/var/lib/wichtel/wichtel.db}
DIR=${BACKUP_DIR:-/var/lib/wichtel/backups}
mkdir -p "$DIR"
cd "$(dirname "$0")/.."
node -e 'require("better-sqlite3")(process.argv[1], { readonly: true }).backup(process.argv[2]).then(() => {})' \
	"$DB" "$DIR/wichtel-$(date +%F).db"
find "$DIR" -name 'wichtel-*.db' -mtime +30 -delete
