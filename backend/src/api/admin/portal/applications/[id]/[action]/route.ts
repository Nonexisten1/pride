import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { decideApplication, inviteApplicant } from "../../../../../../lib/applications"
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (req.params.action === "decision") return res.json(await decideApplication(req, req.params.id))
  if (req.params.action === "invite") return res.json(await inviteApplicant(req, req.params.id))
  return res.sendStatus(404)
}
