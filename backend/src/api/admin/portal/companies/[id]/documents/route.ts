import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getDocuments, postDocument } from "../../../../../../lib/document-api"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  await getDocuments(req, res, true)
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.json(await postDocument(req))
}
