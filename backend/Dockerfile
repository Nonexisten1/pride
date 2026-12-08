FROM oven/bun:1.4.4 AS bun
FROM node:24-bookworm-slim AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile
COPY . .
RUN DATABASE_URL=postgres://build:build@localhost:5432/build REDIS_URL=redis://localhost:6379 \
    JWT_SECRET=build-only-jwt-key-for-medusa-config COOKIE_SECRET=build-only-cookie-key-for-medusa-config \
    STORE_CORS=http://localhost:3000 ADMIN_CORS=http://localhost:9000 \
    AUTH_CORS=http://localhost:3000,http://localhost:9000 MEDUSA_DISABLE_TELEMETRY=true bun run build \
    && mkdir -p .medusa/server/static

FROM gcr.io/distroless/nodejs24-debian13:nonroot
ENV NODE_ENV=production MEDUSA_DISABLE_TELEMETRY=true
WORKDIR /app/.medusa/server
COPY --from=build --chown=65532:65532 /app/node_modules /app/node_modules
COPY --from=build --chown=65532:65532 /app/.medusa/server ./
EXPOSE 9000
CMD ["/app/node_modules/@medusajs/cli/cli.js", "start", "--host", "0.0.0.0"]
