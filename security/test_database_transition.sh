#!/usr/bin/env bash
# Integration rehearsal: Debian/glibc -> Alpine/musl. Synthetic data only.
set -Eeuo pipefail
source infra/production/database-transition.sh
suffix="${GITHUB_RUN_ID:-local}-$$"
old="security-db-source-$suffix"
candidate="security-db-candidate-$suffix"
source_volume="security-db-source-$suffix"
target_volume="security-db-target-$suffix"
backup=$(mktemp -d)
cleanup() {
    docker rm -f "$old" "$candidate" >/dev/null 2>&1 || true
    docker volume rm "$source_volume" "$target_volume" >/dev/null 2>&1 || true
    rm -f -- "$backup/database.dump" "$backup/database.dump.sha256" "$backup/source.fingerprint" "$backup/target.fingerprint"
    rmdir "$backup"
}
trap cleanup EXIT
docker run -d --name "$old" --network none \
    -e POSTGRES_USER=synthetic -e POSTGRES_DB=synthetic -e POSTGRES_PASSWORD=isolated_ci_only \
    -v "$source_volume:/var/lib/postgresql" postgres:18.4 >/dev/null
for ((attempt=0; attempt<60; attempt++)); do
    if docker exec "$old" pg_isready -h 127.0.0.1 -U synthetic -d synthetic >/dev/null 2>&1; then break; fi
    sleep 2
done
docker exec -i "$old" psql -X -v ON_ERROR_STOP=1 -U synthetic -d synthetic <<'SQL'
CREATE TABLE fixture (id bigserial PRIMARY KEY, label text UNIQUE, details jsonb, created_at timestamptz, amount numeric(12,4));
INSERT INTO fixture(label, details, created_at, amount) VALUES
  ('Família fictícia · almoço', '{"restrictions":["example"],"members":4}', '2026-12-09T12:30:00Z', 1.2500),
  ('Maçã, arroz e batatas', '{"note":"ç, á, ü, 🍽️"}', '2026-12-09T20:00:00Z', NULL);
SELECT setval('fixture_id_seq', 47, true);
CREATE TABLE child (parent bigint REFERENCES fixture(id), value text);
INSERT INTO child VALUES (1, 'Synthetic fixture only');
SQL
docker exec "$old" pg_dump -U synthetic -d synthetic -Fc > "$backup/database.dump"
dc() {
    [[ "$1" == run ]] || return 2
    shift
    # Production uses Compose for credentials. This isolated fixture needs no
    # application env files and publishes no network ports.
    docker run -d --name "$candidate" --network none \
        -e POSTGRES_USER=synthetic -e POSTGRES_DB=synthetic -e POSTGRES_PASSWORD=isolated_ci_only \
        -e 'POSTGRES_INITDB_ARGS=--locale-provider=icu --icu-locale=en-US --locale=C.UTF-8' \
        -v "$target_volume:/var/lib/postgresql" nutriflow-security:db
}
prepare_database_volume "$old" "$target_volume" "$backup" "$candidate"
# An interrupted or unverified volume must never be overwritten on retry.
if (prepare_database_volume "$old" "$target_volume" "$backup" "$candidate"); then
    echo 'Existing target volume was incorrectly accepted.' >&2
    exit 1
fi
docker exec "$old" psql -X -v ON_ERROR_STOP=1 -U synthetic -d synthetic -Atc 'SELECT count(*) FROM fixture' | grep -qx 2
echo 'Migration rehearsal passed; source remained intact and an existing target was refused.'
