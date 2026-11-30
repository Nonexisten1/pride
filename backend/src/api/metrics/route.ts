import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { portalMetrics } from "../../lib/portal-metrics"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (process.env.LOCAL_METRICS_ENABLED !== "true" ||
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.localAddress ?? "")) {
    res.sendStatus(404)
    return
  }

  res.set("Content-Type", portalMetrics.contentType)
  res.set("Cache-Control", "no-store")
  res.send(await portalMetrics.metrics())
}
