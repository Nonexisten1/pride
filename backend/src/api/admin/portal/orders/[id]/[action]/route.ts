import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { recordOrderAction } from "../../../../../../lib/order-requests"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const action = req.params.action
  if (action !== "pay" && action !== "ship" && action !== "documents-sent") {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order action not found")
  }
  res.setHeader("Cache-Control", "no-store")
  res.json({ order: await recordOrderAction(req, action) })
}
