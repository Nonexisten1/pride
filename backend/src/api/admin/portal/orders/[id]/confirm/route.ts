import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { recordOrderAction } from "../../../../../../lib/order-requests"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store")
  res.json({ order: await recordOrderAction(req, "confirm") })
}
