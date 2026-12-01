import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http"
import { Counter, Histogram, Registry } from "prom-client"

export const portalMetrics = new Registry()
const labelNames = ["method", "route", "status"] as const
const requests = new Counter({
  name: "portal_http_requests_total",
  help: "Completed portal HTTP requests",
  labelNames,
  registers: [portalMetrics],
})
const duration = new Histogram({
  name: "portal_http_request_duration_seconds",
  help: "Portal HTTP response duration in seconds",
  labelNames,
  registers: [portalMetrics],
})

export function measurePortalRequest(req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) {
  if ((!process.env.METRICS_TOKEN_FILE && process.env.LOCAL_METRICS_ENABLED !== "true") ||
      !/^\/(?:admin\/)?portal(?:\/|\?|$)/i.test(req.originalUrl)) return next()

  const stopTimer = duration.startTimer()
  res.once("finish", () => {
    const path: unknown = req.route?.path
    const route = typeof path === "string" && /^\/(?:admin\/)?portal\//.test(path)
      ? path
      : "unmatched"
    const labels = { method: req.method, route, status: String(res.statusCode) }
    requests.inc(labels)
    stopTimer(labels)
  })
  next()
}
