import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { readOrder } from "../../../../../lib/order-requests"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store")
  res.json({ order: await readOrder(req, true) })
}
