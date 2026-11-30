import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { acceptInvitation } from "../../../../lib/admission"
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.status(201).json(await acceptInvitation(req))
}
