import { timingSafeEqual } from "node:crypto"
import { readFile } from "node:fs/promises"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { portalMetrics } from "../../lib/portal-metrics"

async function canReadMetrics(req: MedusaRequest) {
  const tokenFile = process.env.METRICS_TOKEN_FILE
  if (!tokenFile) {
    return process.env.LOCAL_METRICS_ENABLED === "true" &&
      ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.localAddress ?? "")
  }

  const authorization = req.headers.authorization
  if (!authorization) return false

  const token = (await readFile(tokenFile, "utf8").catch(() => "")).trim()
  if (!token) return false

  const expected = Buffer.from(`Bearer ${token}`)
  const received = Buffer.from(authorization)
  return expected.length === received.length && timingSafeEqual(expected, received)
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!(await canReadMetrics(req))) {
    res.sendStatus(404)
    return
  }

  res.set("Content-Type", portalMetrics.contentType)
  res.set("Cache-Control", "no-store")
  res.send(await portalMetrics.metrics())
}
