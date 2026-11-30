2026-11-27 — Local design approved and implementation started.
2026-11-27 — Added portal metrics, Compose profile, dashboard provisioning and local run instructions.
2026-11-27 — 21 tests, TypeScript and Compose validation passed. Grafana loaded seven panels and Prom++ scraped Linux CPU and memory. Adjusted disk query for Docker Desktop storage.
2026-11-27 — All seven Grafana panel queries returned data during the test. Stopping the separate Medusa instance yielded up=0. Recreating Prom++ retained the test counter and confirmed 1d retention. Restored the port 9000 scrape target.
