import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getDocuments } from "../../../lib/document-api"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  await getDocuments(req, res, false)
}
