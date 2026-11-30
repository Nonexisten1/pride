import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { decideAdditions } from "../../../../../lib/order-requests"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.json({ order: await decideAdditions(req) })
}
