import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listCatalog } from "../../../../lib/portal-catalog"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store")
  res.json(await listCatalog(req))
}
