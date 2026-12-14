const assert = require("node:assert/strict")
const { EventEmitter } = require("node:events")
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs")
const { tmpdir } = require("node:os")
const { join } = require("node:path")
const { test } = require("node:test")
require("ts-node/register/transpile-only")
const { measurePortalRequest, portalMetrics } = require("../src/lib/portal-metrics")
const { GET } = require("../src/api/metrics/route")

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

test("serves staging metrics only with the configured bearer token", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "pride-metrics-"))
  const previous = process.env.METRICS_TOKEN_FILE
  process.env.METRICS_TOKEN_FILE = join(directory, "token")
  t.after(() => {
    if (previous === undefined) delete process.env.METRICS_TOKEN_FILE
    else process.env.METRICS_TOKEN_FILE = previous
    rmSync(directory, { recursive: true, force: true })
  })

  async function getMetrics(authorization, localAddress = "172.20.0.2") {
    const res = {
      status: 200,
      set() {},
      send(body) { this.body = body },
      sendStatus(status) { this.status = status },
    }
    await GET({ socket: { localAddress }, headers: { authorization } }, res)
    return res
  }

  assert.equal((await getMetrics("Bearer staging-test-token")).status, 404)
  writeFileSync(process.env.METRICS_TOKEN_FILE, "staging-test-token\n")
  assert.equal((await getMetrics(undefined, "127.0.0.1")).status, 404)
  assert.equal((await getMetrics("Bearer incorrect")).status, 404)

  const req = { method: "GET", originalUrl: "/portal/callback-hours", route: { path: "/portal/callback-hours" } }
  const res = Object.assign(new EventEmitter(), { statusCode: 200 })
  measurePortalRequest(req, res, () => res.emit("finish"))

  const authorized = await getMetrics("Bearer staging-test-token")
  assert.equal(authorized.status, 200)
  assert.match(authorized.body, /portal_http_requests_total\{method="GET",route="\/portal\/callback-hours",status="200"\} 1/)
})

test('mail gauges publish only aggregate counts, age and worker state',async()=>{
  const {Registry}=require('prom-client')
  const {observeMail}=require('../src/lib/mail-metrics.ts')
  const registry=new Registry()
  const db={raw:async()=>({rows:[{pending:4,failed:1,unknown:0,retrying:2,processing:0,sent:9,oldest:38,worker:1,email:'private@example.test'}]})}
  observeMail(registry,db)
  observeMail(registry,db)
  const metrics=await registry.metrics()
  assert.match(metrics,/portal_mail_messages\{status="pending"\} 4/)
  assert.match(metrics,/portal_mail_oldest_seconds 38/)
  assert.match(metrics,/portal_mail_worker_active 1/)
  assert.doesNotMatch(metrics,/private@example.test/)
})
