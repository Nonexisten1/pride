import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { changeFavorites, readFavorites } from "../../../lib/favorites"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  return res.json(await readFavorites(req))
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  return res.json(await changeFavorites(req))
}
