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
RUN PRIDE_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1 bun run build && mkdir /runtime-cache

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:205ca5a5517c7c6177471aa27774daa918e87e291796688877eded3b01e3f8b6
COPY --from=libc-security /patched/ /
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build --chown=65532:65532 /app/.next/standalone ./
COPY --from=build --chown=65532:65532 /app/.next/static ./.next/static
COPY --from=build --chown=65532:65532 /app/public ./public
COPY --from=build --chown=65532:65532 /runtime-cache/ ./.next/cache/
COPY --from=build --chown=65532:65532 /app/node_modules/ws ./node_modules/ws
COPY --from=build --chown=65532:65532 /app/start-live.mjs ./
COPY --from=build --chown=65532:65532 /app/src/live.mjs ./src/
EXPOSE 3000
CMD ["--import", "./start-live.mjs", "server.js"]
