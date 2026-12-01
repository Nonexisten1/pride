#!/usr/bin/env bash
set -euo pipefail
umask 077

mode=$1
cd "$2"
export BACKEND_IMAGE=$3 FRONTEND_IMAGE=$4
grafana_url=${5:--}
compose=(docker compose --env-file staging.env -f compose.yaml)
services=(backend frontend)
if [[ "$grafana_url" != - ]]; then
  [[ "$grafana_url" =~ ^https://[a-zA-Z0-9][a-zA-Z0-9.-]*/?$ ]]
  export GRAFANA_ROOT_URL="${grafana_url%/}/"
  compose+=(-f monitoring.compose.yaml)
  services+=(prompp grafana)
fi
for image in "$BACKEND_IMAGE" "$FRONTEND_IMAGE"; do
  [[ "$image" =~ ^ghcr\.io/[a-z0-9._/-]+@sha256:[a-f0-9]{64}$ ]]
done

case "$mode" in
  deploy)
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
      export PROMPP_CONFIG_DIGEST
    fi
    "${compose[@]}" pull "${services[@]}"
    "${compose[@]}" up -d --wait --wait-timeout 120 postgres dragonfly
    mkdir -p backups
    backup="backups/pre-migration-$(date -u +%Y%m%dT%H%M%S)-$$.dump"
    "${compose[@]}" exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$backup.partial"
    mv -- "$backup.partial" "$backup"
    "${compose[@]}" run --rm backend /app/node_modules/@medusajs/cli/cli.js db:migrate
    "${compose[@]}" up -d --wait --wait-timeout 120 "${services[@]}"
    ;;
  smoke)
    for service in backend frontend; do
      key="${service^^}_IMAGE"
      container=$("${compose[@]}" ps -q "$service")
      [[ -n "$container" ]]
      [[ $(docker inspect -f '{{.State.Running}} {{.Config.Image}}' "$container") == "true ${!key}" ]]
    done
    if [[ "$grafana_url" != - ]]; then
      prompp=$("${compose[@]}" ps -q prompp)
      ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$prompp")
      [[ -n "$ip" ]]
      for ((attempt = 0; attempt < 15; attempt++)); do
        if curl -fsSG --max-time 3 --data-urlencode 'query=up{job="medusa"}' "http://$ip:9090/api/v1/query" |
          python3 -c 'import json, sys; data = json.load(sys.stdin); sys.exit(not any(sample["value"][1] == "1" for sample in data["data"]["result"]))'; then
          exit 0
        fi
        sleep 3
      done
      echo 'Prom++ did not scrape Medusa successfully' >&2
      exit 1
    fi
    ;;
  *) echo "Unknown staging command: $mode" >&2; exit 1 ;;
esac
