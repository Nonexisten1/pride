#!/usr/bin/env bash
set -euo pipefail
umask 077

mode=$1
cd "$2"
exec 9<.
flock -n 9 || { echo "Staging directory busy" >&2; exit 1; }
export BACKEND_IMAGE=$3 FRONTEND_IMAGE=$4
grafana_url=${5:--}
compose=(docker compose --env-file staging.env -f compose.yaml -f uploads.compose.yaml)
services=(backend worker frontend)
monitoring=(prompp grafana node-exporter container-metrics)
upload_dir=/app/.medusa/server/static
upload_volume=pride-staging-medusa-uploads
if [[ "$grafana_url" != - ]]; then
  [[ "$grafana_url" =~ ^https://[a-zA-Z0-9][a-zA-Z0-9.-]*/?$ ]]
  export GRAFANA_ROOT_URL="${grafana_url%/}/"
  compose+=(-f monitoring.compose.yaml)
fi
for image in "$BACKEND_IMAGE" "$FRONTEND_IMAGE"; do
  [[ "$image" =~ ^ghcr\.io/[a-z0-9._/-]+@sha256:[a-f0-9]{64}$ ]]
done

verify_backup() (
  restore_db="pride_restore_$(date +%s)_$$"
  pg_command() {
    "${compose[@]}" exec -T postgres sh -c 'command=$1; shift; exec "$command" -U "$POSTGRES_USER" "$@"' sh "$@"
  }

  pg_command createdb --template=template0 "$restore_db"
  trap 'pg_command dropdb "$restore_db" || exit 1' EXIT
  pg_command pg_restore --exit-on-error --no-owner --no-privileges -d "$restore_db" < "$1"
  inventory="select tablename from pg_tables where schemaname = 'public' and left(tablename, 7) = 'portal_' order by tablename"
  source_db=$("${compose[@]}" exec -T postgres sh -c 'printf "%s" "$POSTGRES_DB"')
  expected=$(pg_command psql -X -v ON_ERROR_STOP=1 -At -d "$source_db" -c "$inventory")
  restored=$(pg_command psql -X -v ON_ERROR_STOP=1 -At -d "$restore_db" -c "$inventory")
  [[ "$restored" == "$expected" ]] || { echo "Restored portal tables differ from staging" >&2; exit 1; }
  echo "Verified PostgreSQL backup restore before migration."
)

mounted_upload_volume() {
  docker inspect -f '{{range .Mounts}}{{if eq .Destination "/app/.medusa/server/static"}}{{.Name}}{{end}}{{end}}' "$1"
}

replace_backend() (
  local previous volume running helper transfer
  previous=$("${compose[@]}" ps -aq backend)
  if [[ -n "$previous" ]]; then
    volume=$(mounted_upload_volume "$previous")
    if [[ "$volume" != "$upload_volume" ]]; then
      running=$(docker inspect -f '{{.State.Running}}' "$previous")
      helper=$("${compose[@]}" run -d --no-deps backend -e 'setInterval(() => {}, 60000)')
      transfer=
      trap '
        if [[ "$running" == true ]] && docker inspect "$previous" >/dev/null 2>&1; then
          docker start "$previous" >/dev/null || echo "Could not restart the previous backend" >&2
        fi
        docker rm -f "$helper" >/dev/null || echo "Could not remove the upload transfer container" >&2
        if [[ -n "$transfer" ]]; then
          rm -f -- "$transfer/uploads.tar" "$transfer/copy.error"
          rmdir -- "$transfer"
        fi
      ' EXIT
      transfer=$(mktemp -d)
      if [[ "$running" == true ]]; then
        docker stop "$previous" >/dev/null
      fi
      if docker cp -a "$previous:$upload_dir/." - > "$transfer/uploads.tar" 2> "$transfer/copy.error"; then
        docker cp -a - "$helper:$upload_dir/" < "$transfer/uploads.tar"
      elif ! grep -Fq "Could not find the file $upload_dir" "$transfer/copy.error"; then
        cat "$transfer/copy.error" >&2
        exit 1
      fi
    fi
  fi
  "${compose[@]}" up -d --wait --wait-timeout 120 backend worker frontend
)

case "$mode" in
  deploy)
    if ! cmp -s compose.yaml .compose.yaml.pending && ! cmp -s compose.yaml .compose.yaml.managed; then
      echo 'Local compose.yaml differs from the managed version. Reconcile it before deployment.' >&2
      exit 1
    fi
    if [[ ! -e .env.invitation ]]; then
      key=$(openssl rand -hex 32)
      printf 'INVITATION_MAIL_KEY=%s\n' "$key" > .env.invitation.tmp
      mv -T -- .env.invitation.tmp .env.invitation
    fi
    grep -Eq '^INVITATION_MAIL_KEY=[a-f0-9]{64}$' .env.invitation
    docker compose --env-file staging.env -f .compose.yaml.pending -f .uploads.compose.yaml.pending config --quiet
    mv -fT -- .compose.yaml.pending compose.yaml
    cp -- compose.yaml .compose.yaml.managed
    mv -fT -- .uploads.compose.yaml.pending uploads.compose.yaml
    if [[ "$grafana_url" != - ]]; then
      bundle=${6:?Monitoring bundle is required}
      [[ "$bundle" =~ ^\.monitoring-[a-f0-9]{40}\.tar\.gz$ ]]
      (umask 022; tar --no-same-owner --no-overwrite-dir -xzf "$bundle")
      install -d -m 0700 monitoring/secrets
      for secret in metrics-token grafana-admin-password; do
        file="monitoring/secrets/$secret"
        if [[ ! -s "$file" ]]; then
          openssl rand -hex 32 > "$file.tmp"
          mv -fT -- "$file.tmp" "$file"
        fi
        chmod 0444 "$file"
      done
      rm -- "$bundle"
      PROMPP_CONFIG_DIGEST=$(sha256sum monitoring/prometheus.yml | cut -d ' ' -f 1)
      CONTAINER_METRICS_DIGEST=$(sha256sum monitoring/container_metrics.py | cut -d ' ' -f 1)
      MONITORING_UID=$(id -u)
      MONITORING_GID=$(id -g)
      export PROMPP_CONFIG_DIGEST CONTAINER_METRICS_DIGEST MONITORING_UID MONITORING_GID
      install -d -m 0755 monitoring/cgroups monitoring/textfile
      services+=("${monitoring[@]}")
    fi
    "${compose[@]}" pull "${services[@]}"
    "${compose[@]}" up -d --wait --wait-timeout 120 postgres dragonfly
    mkdir -p backups
    backup="backups/pre-migration-$(date -u +%Y%m%dT%H%M%S)-$$.dump"
    "${compose[@]}" exec -T postgres sh -c 'pg_dump -Fc --exclude-table-data=public.portal_mail_control -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$backup.partial"
    mv -- "$backup.partial" "$backup"
    verify_backup "$backup"
    "${compose[@]}" run --rm backend /app/node_modules/@medusajs/cli/cli.js db:migrate
    replace_backend
    if [[ "$grafana_url" != - ]]; then
      backend_pid=$(docker inspect -f '{{.State.Pid}}' "$("${compose[@]}" ps -q backend)")
      postgres_pid=$(docker inspect -f '{{.State.Pid}}' "$("${compose[@]}" ps -q postgres)")
      python3 monitoring/container_metrics.py "$backend_pid" "$postgres_pid" > monitoring/cgroups/.containers.tmp
      mv -fT -- monitoring/cgroups/.containers.tmp monitoring/cgroups/containers.json
      "${compose[@]}" up -d --wait --wait-timeout 120 --no-deps "${monitoring[@]}"
    fi
    ;;
  smoke)
    for service in backend worker frontend; do
      key="${service^^}_IMAGE"
      if [[ "$service" == worker ]]; then key=BACKEND_IMAGE; fi
      container=$("${compose[@]}" ps -q "$service")
      [[ -n "$container" ]]
      [[ $(docker inspect -f '{{.State.Running}} {{.Config.Image}}' "$container") == "true ${!key}" ]]
    done
    frontend=$("${compose[@]}" ps -q frontend)
    docker exec -i "$frontend" /nodejs/bin/node - "${6:?Public portal origin is required}" <<'JS'
const WebSocket = require('ws')
const origin = process.argv[2]
const socket = new WebSocket(new URL('/chat-live', origin.replace('https:', 'wss:')), {
  origin, headers: { Cookie: 'pride_customer=staging-smoke-invalid' }, handshakeTimeout: 8000,
})
const timeout = setTimeout(() => { console.error('Chat smoke timed out'); process.exit(1) }, 12000)
socket.on('open', () => console.log('Chat WebSocket opened'))
socket.on('error', error => { console.error(error.message); process.exit(1) })
socket.on('message', () => { console.error('Invalid session received chat data'); process.exit(1) })
socket.on('close', code => {
  clearTimeout(timeout)
  console.log('Chat close code:', code)
  if (code !== 1008) process.exitCode = 1
})
JS
    backend=$("${compose[@]}" ps -q backend)
    if [[ $(mounted_upload_volume "$backend") != "$upload_volume" ]]; then
      echo 'The staging backend needs a persistent volume for Medusa uploads' >&2
      exit 1
    fi
    file_url=$(docker inspect -f '{{range .Config.Env}}{{if eq (index (split . "=") 0) "MEDUSA_FILE_BASE_URL"}}{{println .}}{{end}}{{end}}' "$backend")
    if [[ ! "$file_url" =~ ^MEDUSA_FILE_BASE_URL=https://[a-zA-Z0-9][a-zA-Z0-9.-]*(:[0-9]+)?/static$ ]]; then
      echo 'The staging backend needs a public HTTPS MEDUSA_FILE_BASE_URL ending in /static' >&2
      exit 1
    fi
    if [[ "$grafana_url" != - ]]; then
      prompp=$("${compose[@]}" ps -q prompp)
      ip=$(docker inspect -f '{{with index .NetworkSettings.Networks "pride-staging_default"}}{{.IPAddress}}{{end}}' "$prompp")
      [[ -n "$ip" ]]
      query='(up{job="medusa"} == 1)
        and on() (up{job="node-exporter"} == 1)
        and on() node_cpu_seconds_total and on() node_memory_MemTotal_bytes and on() node_disk_read_bytes_total
        and on() (node_textfile_scrape_error == 0) and on() (time() - staging_container_sampled_at_seconds < 30)
        and on() (count(staging_container_cpu_seconds_total) == 2)
        and on() (count(staging_container_memory_bytes) == 2)
        and on() (count(staging_container_disk_bytes_total) == 4)
        and on() portal_pg_pool_connections_in_use and on() portal_pg_pool_pending_acquires
        and on() (portal_pg_pool_acquire_duration_seconds_count{outcome="success"} > 0)'
      for ((attempt = 0; attempt < 15; attempt++)); do
        if curl -fsSG --max-time 3 --data-urlencode "query=$query" "http://$ip:9090/api/v1/query" |
          python3 -c 'import json, sys; data = json.load(sys.stdin); sys.exit(not any(sample["value"][1] == "1" for sample in data["data"]["result"]))'; then
          exit 0
        fi
        sleep 3
      done
      echo 'Prom++ did not receive Medusa, pool, host and container metrics' >&2
      exit 1
    fi
    ;;
  *) echo "Unknown staging command: $mode" >&2; exit 1 ;;
esac
