const assert = require("node:assert/strict")
const { EventEmitter } = require("node:events")
const { test } = require("node:test")
require("ts-node/register/transpile-only")
const { measurePortalRequest, portalMetrics } = require("../src/lib/portal-metrics")

test("records final response status and route template without request data", async (t) => {
  const previous = process.env.LOCAL_METRICS_ENABLED
  t.after(() => {
    if (previous === undefined) delete process.env.LOCAL_METRICS_ENABLED
    else process.env.LOCAL_METRICS_ENABLED = previous
  })
  process.env.LOCAL_METRICS_ENABLED = "true"
  const req = { method: "GET", originalUrl: "/portal/orders/private-id?token=private" }
  const res = Object.assign(new EventEmitter(), { statusCode: 200 })

  measurePortalRequest(req, res, () => {
    req.route = { path: "/portal/orders/:id" }
    res.statusCode = 503
    res.emit("finish")
  })

  const labels = 'method="GET",route="/portal/orders/:id",status="503"'
  const metrics = await portalMetrics.metrics()
  assert.ok(metrics.includes('portal_http_requests_total{' + labels + '} 1'))
  assert.ok(metrics.includes('portal_http_request_duration_seconds_count{' + labels + '} 1'))
  assert.doesNotMatch(metrics, /private/)
})
