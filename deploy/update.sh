#!/usr/bin/env bash
# Lives next to compose.yaml on the VPS and runs from cron every few minutes.
# Pulls the image named in compose.yaml; if it changed, backs up the database and
# recreates the container. Only needs Docker on the host.
#   */5 * * * * /opt/stacks/weihnachts-wichtel/update.sh >> /var/log/wichtel-update.log 2>&1
set -euo pipefail
cd "$(dirname "$0")"
SERVICE=wichtel

exec 9>.update.lock
flock -n 9 || exit 0

docker compose pull --quiet "$SERVICE"
IMAGE=$(docker compose config --images "$SERVICE")
NEW=$(docker image inspect --format '{{.Id}}' "$IMAGE")
CONTAINER=$(docker compose ps --quiet "$SERVICE")
RUNNING=$([ -n "$CONTAINER" ] && docker inspect --format '{{.Image}}' "$CONTAINER" || true)
[ "$NEW" = "$RUNNING" ] && exit 0

echo "$(date -Is) updating to $IMAGE ($NEW)"
if [ -n "$CONTAINER" ]; then
	docker compose exec -T "$SERVICE" node scripts/backup.js pre-update
fi
docker compose up -d "$SERVICE"
docker image prune --force >/dev/null
