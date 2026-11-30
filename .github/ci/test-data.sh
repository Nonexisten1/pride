#!/usr/bin/env bash
set -euo pipefail

cd backend
docker compose up -d --wait --wait-timeout 120 postgres dragonfly
touch .env
bun run db:migrate
SEED_DEMO=true bun run seed
SEED_DEMO=true bun run seed
bun run admin:create -e "$SMOKE_ADMIN_EMAIL" -p "$SMOKE_ADMIN_PASSWORD"
bun run portal:admin
bun run test:admission:setup
