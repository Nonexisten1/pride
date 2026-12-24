FROM node:24-alpine3.25@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS node
FROM node AS runtime
RUN apk add --root /runtime --initdb --no-cache --no-scripts \
    --repositories-file /etc/apk/repositories --keys-dir /etc/apk/keys \
    alpine-release ca-certificates-bundle libstdc++ \
    && mkdir -m 1777 /runtime/tmp \
    && mkdir -p /runtime/home/nonroot \
    && chown 65532:65532 /runtime/home/nonroot

FROM oven/bun:1.4.4-alpine AS bun
FROM node AS build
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

FROM scratch
COPY --from=runtime /runtime/ /
COPY --from=node /usr/local/bin/node /nodejs/bin/node
ENV PATH=/nodejs/bin HOME=/home/nonroot
USER 65532:65532
ENTRYPOINT ["/nodejs/bin/node"]
ENV NODE_ENV=production MEDUSA_DISABLE_TELEMETRY=true
WORKDIR /app/.medusa/server
COPY --from=build --chown=65532:65532 /app/node_modules /app/node_modules
COPY --from=build --chown=65532:65532 /app/private-files /app/private-files
COPY --from=build --chown=65532:65532 /app/.medusa/server ./
EXPOSE 9000
CMD ["/app/node_modules/@medusajs/cli/cli.js", "start", "--host", "0.0.0.0"]
