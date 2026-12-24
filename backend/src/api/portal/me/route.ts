import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { buyerContact, customerAccount } from "../../../lib/admission"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { company, email, memberId } = await customerAccount(req)
  const { id, company_name, company_location, inn, manager_id } = company
  const contact = req.query.contact === "1" ? await buyerContact(req.scope, company, email) : undefined
  res.json({ company: { id, company_name, company_location, inn, manager_id }, email, member_id: memberId, contact })
}
