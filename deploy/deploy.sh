#!/usr/bin/env bash
# Pull-based deploy, run every few minutes by wichtel-deploy.timer as user wichtel.
# Builds the newest commit of the `production` branch into its own release directory,
# then switches the `current` symlink and restarts the app. A failed build leaves the
# running version untouched. Usage: deploy.sh [--force]
set -euo pipefail

BASE=${BASE:-/opt/weihnachts-wichtel}
BRANCH=${BRANCH:-production}
REPO=$BASE/repo
DB=${DATABASE_PATH:-/var/lib/wichtel/wichtel.db}
RESTART=${RESTART:-sudo /usr/bin/systemctl restart wichtel}
KEEP=3

exec 9>"$BASE/deploy.lock"
flock -n 9 || exit 0

git -C "$REPO" fetch --quiet origin "+refs/heads/$BRANCH:refs/heads/$BRANCH"
SHA=$(git -C "$REPO" rev-parse "$BRANCH")
# Compare against the last deployed commit, not the `current` symlink, so a manual rollback
# (pointing `current` at an older release) sticks until the next commit arrives.
DEPLOYED=$(cat "$BASE/deployed" 2>/dev/null || echo none)
CURRENT=$(basename "$(readlink "$BASE/current" 2>/dev/null || echo none)")
RELEASE=$BASE/releases/$SHA
if [ "${1:-}" != "--force" ]; then
	[ "$SHA" = "$DEPLOYED" ] && exit 0
	# Don't retry a broken build every few minutes; the next commit (or --force) tries again.
	[ -e "$RELEASE.failed" ] && exit 0
fi

echo "Deploying $SHA (was $CURRENT)"
trap 'cd "$BASE"; rm -rf "$RELEASE"; touch "$RELEASE.failed"; echo "Deploy of $SHA failed, still running $CURRENT" >&2' ERR
rm -f "$RELEASE.failed"
rm -rf "$RELEASE"
mkdir -p "$RELEASE"
git -C "$REPO" archive "$SHA" | tar -x -C "$RELEASE"

cd "$RELEASE"
npm ci --no-audit --no-fund
npm run build
npm prune --omit=dev --no-audit --no-fund

if [ -f "$DB" ]; then DATABASE_PATH=$DB "$RELEASE/deploy/backup.sh"; fi

ln -sfn "$RELEASE" "$BASE/current.new"
mv -T "$BASE/current.new" "$BASE/current"
$RESTART
echo "$SHA" >"$BASE/deployed"
echo "Deployed $SHA"

# Keep the newest releases for quick rollbacks
ls -1dt "$BASE"/releases/*/ | tail -n +$((KEEP + 1)) | xargs -r rm -rf
