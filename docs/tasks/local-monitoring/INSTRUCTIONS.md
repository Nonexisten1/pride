# Local monitoring

- Start Grafana, Prom++, and node_exporter on demand with a Compose profile.
- Keep Grafana on loopback and scrape targets private. Keep local history for 24 hours in a named volume.
- Dashboard covers portal HTTP method, route template, and status, plus Linux Docker CPU, RAM, and disk. Defer alerts and server deployment.

## Open questions

- Server retention, alert thresholds, and notification channel.
