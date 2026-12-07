import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { customerAccount, companyView } from "../../../lib/admission"
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { company, email, memberId } = await customerAccount(req)
  res.json({ company: companyView(company), email, member_id: memberId })
}
