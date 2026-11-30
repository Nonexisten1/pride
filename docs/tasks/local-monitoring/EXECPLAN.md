# Add on-demand local monitoring

This ExecPlan follows the repository guidance in PLANS.md. Keep the progress, discoveries, decisions, and outcomes current.

## Purpose

See portal traffic and Linux Docker resources in Grafana and detect when Medusa stops answering metric scrapes.

## Progress

- [x] Confirm local scope and acceptance.
- [x] (2026-11-27) Instrumented portal API and tested HTTP labels.
- [x] (2026-11-27) Provisioned the Compose services, data source, and dashboard.
- [x] (2026-11-27) Verified traffic, outage detection, all seven panel queries, and persistence across Prom++ recreation.

## Surprises & Discoveries

Medusa binds to 127.0.0.1:9000. Docker Desktop reached the loopback listener through host.docker.internal. The Linux data disk on this Windows Docker Desktop installation was mounted at /mnt/docker-desktop-disk.

## Decision Log

Keep the existing backend bind address. Use the monitoring profile to start services on demand and retain one day of time series on disk.

Grafana uses anonymous Viewer access on loopback port 3300, which avoids a collision with the portal frontend on port 3000.

## Context and plan of work

Medusa routes live under backend/src/api and request middleware is registered in backend/src/api/middlewares.ts. Record the final status and elapsed time for portal requests. Export Prometheus text at /metrics only when local collection is enabled. Configure backend/compose.yaml to run Grafana, Prom++, and node_exporter with configuration under backend/monitoring.

## Validation and acceptance

From backend run npm test, npm run typecheck, and docker compose --profile monitoring config --quiet. Start the documented stack and generate requests to /portal/callback-hours. Verify the requests and CPU, memory, and disk data in Grafana, then stop Medusa and observe scrape availability fall to zero. Restart and check recovery and retained history.

## Idempotence and recovery

Repeat Compose up and stop as needed. Preserve named volumes across restarts.

## Outcomes & Retrospective

Grafana loaded seven panels and each query returned samples. Prom++ registered a successful scrape of the test Medusa on port 19000, collected GET /portal/callback-hours 200, then reported up=0 after shutdown. Historical counter samples remained available after Prom++ was recreated with the standard 9000 target. TypeScript, Compose validation, and 21 tests passed. The existing Medusa process on port 9000 needs to be restarted with LOCAL_METRICS_ENABLED=true to serve metrics.
