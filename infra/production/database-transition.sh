#!/usr/bin/env bash
# Sourced by the root promotion entrypoint and exercised with synthetic data in CI.
# No volume is deleted by these functions. The caller must stop application writes.

database_fingerprint() {
    local container=$1 destination=$2
    docker exec -i "$container" sh -c 'exec psql -X -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$destination" <<'SQL'
SET timezone = 'UTC';
SET datestyle = 'ISO, MDY';
SET extra_float_digits = 3;
SELECT format('SELECT %L, count(*), coalesce(md5(string_agg(md5(to_jsonb(t)::text), '''' ORDER BY md5(to_jsonb(t)::text) COLLATE "C")), md5('''')) FROM %I.%I t;',
              n.nspname || '.' || c.relname, n.nspname, c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'p') AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
ORDER BY n.nspname COLLATE "C", c.relname COLLATE "C"
\gexec
SELECT format('SELECT %L, last_value, is_called FROM %I.%I;',
              n.nspname || '.' || c.relname, n.nspname, c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'S' AND n.nspname !~ '^pg_'
ORDER BY n.nspname COLLATE "C", c.relname COLLATE "C"
\gexec
SELECT extname, extversion FROM pg_extension ORDER BY extname COLLATE "C";
SELECT count(*) FROM pg_index WHERE NOT indisvalid;
SQL
}

prepare_database_volume() {
    local source=$1 target_volume=$2 backup=$3 candidate=$4
    # dc is the caller's Compose function; it supplies private credentials without
    # putting them in command arguments, output, or repository files.
    if docker volume inspect "$target_volume" >/dev/null 2>&1; then
        echo 'Target database volume already exists but is not the active source. Refusing to overwrite it; inspect the previous migration attempt.' >&2
        return 1
    fi
    local extensions
    extensions=$(docker exec "$source" sh -c 'exec psql -X -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT extname FROM pg_extension WHERE extname <> '\''plpgsql'\''"')
    if [[ -n "$extensions" ]]; then
        echo 'Non-default PostgreSQL extensions require an explicit compatibility review.' >&2
        return 1
    fi
    database_fingerprint "$source" "$backup/source.fingerprint"
    dc run --detach --no-deps --name "$candidate" db >/dev/null
    local ready=false
    for ((attempt=0; attempt<60; attempt++)); do
        if docker exec "$candidate" sh -c 'pg_isready -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; then
            ready=true
            break
        fi
        sleep 2
    done
    [[ "$ready" == true ]] || { echo 'Isolated target database did not start.' >&2; return 1; }
    # The new database is initialized by Compose with ICU, not the former glibc
    # collation. A logical restore rebuilds indexes using the target's collator.
    docker exec -i "$candidate" sh -c 'exec pg_restore --no-owner --exit-on-error --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$backup/database.dump"
    database_fingerprint "$candidate" "$backup/target.fingerprint"
    cmp "$backup/source.fingerprint" "$backup/target.fingerprint"
    # Retain hashes privately; never print row values or personal information.
    sha256sum "$backup/database.dump" > "$backup/database.dump.sha256"
    docker stop "$candidate" >/dev/null
    docker rm "$candidate" >/dev/null
    echo 'Logical database migration verified: all table contents, sequence states, extensions and invalid-index counts match.'
}
