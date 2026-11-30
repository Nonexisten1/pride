import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listOrders, submitOrder } from "../../../lib/order-requests"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json(await listOrders(req, false))
}
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { order, created } = await submitOrder(req)
  res.status(created ? 201 : 200).json({ order })
}
