import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { readOrder } from "../../../../lib/order-requests"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ order: await readOrder(req, false) })
}
