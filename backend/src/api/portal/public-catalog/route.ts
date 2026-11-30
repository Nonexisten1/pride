import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listPublicCatalog } from "../../../lib/portal-catalog"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json(await listPublicCatalog(req))
}
