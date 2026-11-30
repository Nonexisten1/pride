#!/usr/bin/env bash
set -euo pipefail
umask 077

mode=$1
cd "$2"
export BACKEND_IMAGE=$3 FRONTEND_IMAGE=$4
compose=(docker compose --env-file staging.env -f compose.yaml)
for image in "$BACKEND_IMAGE" "$FRONTEND_IMAGE"; do
  [[ "$image" =~ ^ghcr\.io/[a-z0-9._/-]+@sha256:[a-f0-9]{64}$ ]]
done

case "$mode" in
  deploy)
    "${compose[@]}" pull backend frontend
    "${compose[@]}" up -d --wait --wait-timeout 120 postgres dragonfly
    mkdir -p backups
    backup="backups/pre-migration-$(date -u +%Y%m%dT%H%M%S)-$$.dump"
    "${compose[@]}" exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$backup.partial"
    mv -- "$backup.partial" "$backup"
    "${compose[@]}" run --rm backend /app/node_modules/@medusajs/cli/cli.js db:migrate
    "${compose[@]}" up -d --wait --wait-timeout 120 backend frontend
    ;;
  smoke)
    for service in backend frontend; do
      key="${service^^}_IMAGE"
      container=$("${compose[@]}" ps -q "$service")
      [[ -n "$container" ]]
      [[ $(docker inspect -f '{{.State.Running}} {{.Config.Image}}' "$container") == "true ${!key}" ]]
    done
    ;;
  *) echo "Unknown staging command: $mode" >&2; exit 1 ;;
esac
