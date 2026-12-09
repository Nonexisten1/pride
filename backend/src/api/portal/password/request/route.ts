import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { requestPasswordMail } from "../../../../lib/password-mail"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await requestPasswordMail(req.scope, req.body, req.ip ?? "unknown")
  res.sendStatus(202)
}
