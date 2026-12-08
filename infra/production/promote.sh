#!/usr/bin/env bash
# Root-owned entrypoint. Copies are installed outside the repository on the server.
set -Eeuo pipefail
umask 077
sha=${1:?Usage: nutriflowai-promote FULL_GIT_SHA}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo 'A full Git SHA is required.' >&2; exit 2; }
base=/opt/nutriflowai
envfile=/etc/nutriflowai/compose.env
exec 9>/run/lock/nutriflowai-promote.lock
flock -n 9 || { echo 'Another promotion is running.' >&2; exit 1; }
git -C "$base/repository" fetch --prune origin
git -C "$base/repository" cat-file -e "$sha^{commit}"
# Only commits reachable from a remote branch in this repository may be deployed.
git -C "$base/repository" for-each-ref --contains "$sha" --format='%(refname)' refs/remotes/origin/ | grep -q .
release="$base/releases/$sha"
if [[ ! -d "$release" ]]; then
    mkdir -p "$release"
    git -C "$base/repository" archive "$sha" | tar -x -C "$release"
fi
export RELEASE_SHA="$sha"
dc() { docker compose --env-file "$envfile" -f "$release/infra/production/compose.yml" "$@"; }
previous=$(cat "$base/deployed-sha" 2>/dev/null || true)
backup=/var/backups/nutriflowai/"$(date -u +%Y%m%dT%H%M%SZ)-$sha"
mkdir -p "$backup"
cp "$envfile" "$backup/compose.env"
dc config --quiet
# Build before interrupting services or changing the database.
dc build --pull api web
dc up -d --wait db
dc exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup/database.dump"
test -s "$backup/database.dump"
restore_services() {
    status=$?
    trap - ERR
    if [[ -n "$previous" && -d "$base/releases/$previous" ]]; then
        RELEASE_SHA="$previous" docker compose --env-file "$envfile" \
          -f "$base/releases/$previous/infra/production/compose.yml" up -d --wait api web || true
    fi
    echo "Promotion failed. Backup: $backup. Database was NOT restored automatically; inspect migration compatibility before rollback." >&2
    exit "$status"
}
trap restore_services ERR
# Stop API writes during migrations. Database backups are never restored over live writes.
dc stop web api || true
dc run --rm --no-deps api python -m alembic upgrade head
dc up -d --wait api web
dc exec -T api python -c "import json,urllib.request; p=json.load(urllib.request.urlopen('http://127.0.0.1:8000/api/health')); assert p['status']=='ok' and p['environment']=='production'"
curl --fail --silent --show-error http://127.0.0.1:18080/_health >/dev/null
test "$(curl --silent --output /dev/null --write-out '%{http_code}' http://127.0.0.1:18080/api/auth/me)" = 401
printf '%s\n' "$sha" > "$base/deployed-sha.tmp"
mv "$base/deployed-sha.tmp" "$base/deployed-sha"
ln -sfn "$release" "$base/current"
trap - ERR
echo "NutriFlow AI promoted: $sha. Pre-migration backup: $backup"
