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
source "$release/infra/production/database-transition.sh"
previous=$(cat "$base/deployed-sha" 2>/dev/null || true)
backup=/var/backups/nutriflowai/"$(date -u +%Y%m%dT%H%M%SZ)-$sha"
mkdir -p "$backup"
cp "$envfile" "$backup/compose.env"
dc config --quiet
# Build before interrupting services or changing the database.
dc build --pull api web db
candidate="nutriflowai-db-prepare-${sha:0:12}"
restore_services() {
    status=$?
    trap - ERR
    docker rm -f "$candidate" >/dev/null 2>&1 || true
    if [[ -n "$previous" && -d "$base/releases/$previous" ]]; then
        RELEASE_SHA="$previous" docker compose --env-file "$envfile" \
          -f "$base/releases/$previous/infra/production/compose.yml" up -d --wait db api web || true
    fi
    echo "Promotion failed. Backup: $backup. Database was NOT restored automatically; inspect migration compatibility before rollback." >&2
    exit "$status"
}
trap restore_services ERR
# Stop API writes during migrations. Database backups are never restored over live writes.
dc stop web api
source_db=$(dc ps -q db)
[[ -n "$source_db" ]] || { echo 'No running source database; initial installation needs a separate bootstrap.' >&2; false; }
source_volume=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql"}}{{.Name}}{{end}}{{end}}' "$source_db")
target_volume=$(dc config --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["volumes"]["database"]["name"])')
[[ -n "$source_volume" && -n "$target_volume" ]] || { echo 'Expected named PostgreSQL volumes.' >&2; false; }
# Back up the RUNNING OLD image, after stopping writes and BEFORE replacing db.
docker exec "$source_db" sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup/database.dump"
test -s "$backup/database.dump"
docker exec -i "$source_db" pg_restore --list < "$backup/database.dump" > "$backup/database.contents"
if [[ "$source_volume" != "$target_volume" ]]; then
    prepare_database_volume "$source_db" "$target_volume" "$backup" "$candidate"
else
    # An environment override must not silently mount the original glibc cluster
    # into the new musl image instead of performing the logical transition.
    docker exec "$source_db" test -f /etc/alpine-release
fi
dc up -d --wait db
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
