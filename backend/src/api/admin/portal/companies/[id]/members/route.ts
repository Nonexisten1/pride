import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { admission, scopedCompany } from "../../../../../../lib/admission"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const company = await scopedCompany(req, req.params.id)
  const members = await admission(req.scope).listCompanyMembers({ company_id: company.id }, { order: { created_at: "ASC" } })
  res.json({ members: members.map(member => ({
    id: member.id,
    email: member.email,
    status: member.disabled_at ? "disabled" : member.customer_id ? "active" : "invited",
    expires_at: member.invitation_expires_at,
  })) })
}
