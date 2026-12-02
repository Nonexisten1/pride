#!/usr/bin/env bash
set -euo pipefail
umask 077

root=$(git rev-parse --show-toplevel)
base=${CI_BASE_SHA:-}
if [[ -z "$base" || "$base" == 0000000000000000000000000000000000000000 ]]; then
  base=$(git rev-parse HEAD^1)
fi
[[ "$base" =~ ^[0-9a-f]{40}$ ]]
git cat-file -e "$base^{commit}"

source_db="migration_source_$$"
restored_db="migration_restored_$$"
local_url() {
  node -e '
    const [variable, database] = process.argv.slice(1);
    const url = new URL(process.env[variable]);
    const protocols = variable === "DATABASE_URL" ? ["postgres:", "postgresql:"] : ["redis:"];
    if (!protocols.includes(url.protocol) || url.hostname !== "127.0.0.1") {
      throw new Error("Migration checks require local CI data services");
    }
    url.pathname = "/" + database;
    process.stdout.write(url.href);
  ' "$1" "$2"
}
source_url=$(local_url DATABASE_URL "$source_db")
restored_url=$(local_url DATABASE_URL "$restored_db")
source_redis=$(local_url REDIS_URL 11)
restored_redis=$(local_url REDIS_URL 12)
work=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/pride-migration.XXXXXXXX")
compose=(docker compose -f "$root/backend/compose.yaml")
source_created=false
restored_created=false
server_pid=
stop_server() {
  if [[ -n "$server_pid" ]]; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
    server_pid=
  fi
}
cleanup() {
  local status=$?
  stop_server
  if (( status != 0 )); then
    tail -n 75 "$work/server.log" 2>/dev/null || true
  fi
  if "$restored_created"; then
    "${compose[@]}" exec -T postgres dropdb --force -U "$POSTGRES_USER" "$restored_db" || status=1
  fi
  if "$source_created"; then
    "${compose[@]}" exec -T postgres dropdb --force -U "$POSTGRES_USER" "$source_db" || status=1
  fi
  rm -rf -- "$work"
  exit "$status"
}
trap cleanup EXIT

git archive "$base" backend | tar -xf - -C "$work"
"${compose[@]}" exec -T postgres createdb -U "$POSTGRES_USER" "$source_db"
source_created=true
"${compose[@]}" exec -T postgres createdb -U "$POSTGRES_USER" -T template0 "$restored_db"
restored_created=true

export NODE_ENV=development
export ADMISSION_FIXTURE_PATH="$work/fixtures.json"
export MIGRATION_SNAPSHOT="$work/snapshot.json"
base_backend="$work/backend"
(
  cd "$base_backend"
  export DATABASE_URL="$source_url" REDIS_URL="$source_redis"
  touch .env
  bun install --frozen-lockfile
  bun run db:migrate
  SEED_DEMO=true bun run seed
  bun run admin:create -e "$SMOKE_ADMIN_EMAIL" -p "$SMOKE_ADMIN_PASSWORD"
  bun run portal:admin
  bun run test:admission:setup
)

start_server() {
  local directory=$1 database=$2 redis=$3 port=$4
  (
    cd "$directory"
    export DATABASE_URL="$database" REDIS_URL="$redis"
    exec node ./node_modules/@medusajs/cli/cli.js start --host 127.0.0.1 --port "$port"
  ) >"$work/server.log" 2>&1 &
  server_pid=$!
  export MIGRATION_API="http://127.0.0.1:$port"
  curl -fsS --retry 30 --retry-all-errors --retry-delay 2 --max-time 5 \
    --retry-max-time 90 --output /dev/null "$MIGRATION_API/health"
}

export MIGRATION_BASE_STAFF_INVITATIONS=false
if [[ -f "$base_backend/src/api/admin/portal/staff/invitations/route.ts" ]]; then
  export MIGRATION_BASE_STAFF_INVITATIONS=true
fi
start_server "$base_backend" "$source_url" "$source_redis" 9160
node "$root/backend/tests/migration-upgrade.cjs" snapshot
stop_server

"${compose[@]}" exec -T postgres pg_dump -Fc -U "$POSTGRES_USER" -d "$source_db" > "$work/backup.dump"
"${compose[@]}" exec -T postgres pg_restore --exit-on-error --no-owner --no-privileges \
  -U "$POSTGRES_USER" -d "$restored_db" < "$work/backup.dump"
(
  cd "$root/backend"
  DATABASE_URL="$restored_url" REDIS_URL="$restored_redis" bun run db:migrate
)
start_server "$root/backend" "$restored_url" "$restored_redis" 9161
node "$root/backend/tests/migration-upgrade.cjs" verify
