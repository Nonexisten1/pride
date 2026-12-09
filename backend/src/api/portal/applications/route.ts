import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { submitApplication } from "../../../lib/applications"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const result = await submitApplication(req)
  if (result === "registered") return res.status(409).json({ code: "EMAIL_REGISTERED" })
  if (result === "limited") return res.status(429).json({ code: "TOO_MANY_REQUESTS" })
  return res.status(202).json({ accepted: true })
}
