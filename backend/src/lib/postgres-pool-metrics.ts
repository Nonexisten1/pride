import { Gauge, Histogram, type Registry } from "prom-client"

export type PostgresPool = {
  numUsed(): number
  numPendingAcquires(): number
  on(event: "acquireRequest" | "acquireSuccess" | "acquireFail", listener: (eventId: number) => void): unknown
}

export function observePostgresPool(pool: PostgresPool, registry: Registry) {
  const connections = "portal_pg_pool_connections_in_use"
  if (registry.getSingleMetric(connections)) return

  registry.registerMetric(new Gauge({
    name: connections,
    help: "PostgreSQL connections checked out from the Medusa pool",
    registers: [],
    collect() { this.set(pool.numUsed()) },
  }))
  registry.registerMetric(new Gauge({
    name: "portal_pg_pool_pending_acquires",
    help: "Requests waiting for a PostgreSQL connection from the Medusa pool",
    registers: [],
    collect() { this.set(pool.numPendingAcquires()) },
  }))
  const duration = new Histogram({
    name: "portal_pg_pool_acquire_duration_seconds",
    help: "Time spent acquiring a PostgreSQL connection from the Medusa pool",
    labelNames: ["outcome"] as const,
    buckets: [0.0001, 0.0005, 0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 5, 30, 60],
    registers: [registry],
  })
  const pending = new Map<number, number>()
  function finish(id: number, outcome: "success" | "error") {
    const started = pending.get(id)
    if (started === undefined) return
    pending.delete(id)
    duration.observe({ outcome }, (performance.now() - started) / 1000)
  }
  pool.on("acquireRequest", (id) => pending.set(id, performance.now()))
  pool.on("acquireSuccess", (id) => finish(id, "success"))
  pool.on("acquireFail", (id) => finish(id, "error"))
}
