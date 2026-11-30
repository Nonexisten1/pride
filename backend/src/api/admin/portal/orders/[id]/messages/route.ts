import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { orderMessages } from "../../../../../../lib/order-requests"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store")
  res.json({ messages: await orderMessages(req, true) })
}
