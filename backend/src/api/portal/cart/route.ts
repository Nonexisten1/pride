import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { editCart, readCart } from "../../../lib/cart"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ cart: await readCart(req) })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.json(await editCart(req))
}
