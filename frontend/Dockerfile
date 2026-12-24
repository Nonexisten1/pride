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
RUN PRIDE_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1 bun run build && mkdir /runtime-cache

FROM scratch
COPY --from=runtime /runtime/ /
COPY --from=node /usr/local/bin/node /nodejs/bin/node
ENV PATH=/nodejs/bin HOME=/home/nonroot
USER 65532:65532
ENTRYPOINT ["/nodejs/bin/node"]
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
