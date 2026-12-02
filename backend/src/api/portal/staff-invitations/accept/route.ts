import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { acceptStaffInvitation } from "../../../../lib/staff-invitations"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.json(await acceptStaffInvitation(req))
}
