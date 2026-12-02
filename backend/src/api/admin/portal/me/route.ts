import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { staffFor } from "../../../../lib/admission"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { role } = await staffFor(req)
  res.json({ role })
}
