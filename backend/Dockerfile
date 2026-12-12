# Remove this layer once the distroless base ships a patched libc6.
FROM debian:13-slim AS libc-security
RUN apt-get update -qq \
    && apt-get download libc6 \
    && dpkg --compare-versions "$(dpkg-deb -f libc6_*.deb Version)" ge 2.41-12+deb13u6 \
    && dpkg-deb -x libc6_*.deb /patched \
    && dpkg-deb -e libc6_*.deb /libc-control \
    && install -D -m 0644 /libc-control/control /patched/var/lib/dpkg/status.d/libc6 \
    && install -m 0644 /libc-control/md5sums /patched/var/lib/dpkg/status.d/libc6.md5sums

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
    && mkdir -p .medusa/server/static /app/private-files

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:205ca5a5517c7c6177471aa27774daa918e87e291796688877eded3b01e3f8b6
COPY --from=libc-security /patched/ /
ENV NODE_ENV=production MEDUSA_DISABLE_TELEMETRY=true
WORKDIR /app/.medusa/server
COPY --from=build --chown=65532:65532 /app/node_modules /app/node_modules
COPY --from=build --chown=65532:65532 /app/private-files /app/private-files
COPY --from=build --chown=65532:65532 /app/.medusa/server ./
EXPOSE 9000
CMD ["/app/node_modules/@medusajs/cli/cli.js", "start", "--host", "0.0.0.0"]
