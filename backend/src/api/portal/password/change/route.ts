import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { changePassword } from "../../../../lib/passwords"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await changePassword(req)
  res.sendStatus(204)
}
