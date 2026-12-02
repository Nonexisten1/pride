import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { manageStaffInvitation } from "../../../../../lib/staff-invitations"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.json(await manageStaffInvitation(req))
}
