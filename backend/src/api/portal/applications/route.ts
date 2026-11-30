import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { submitApplication } from "../../../lib/admission"
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await submitApplication(req)
  res.status(202).json({ accepted: true })
}
