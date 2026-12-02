import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { previewStaffInvitation } from "../../../lib/staff-invitations"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.json(await previewStaffInvitation(req))
}
