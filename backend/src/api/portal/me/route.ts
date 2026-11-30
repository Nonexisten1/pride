import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { customerCompany, companyView } from "../../../lib/admission"
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const company = await customerCompany(req)
  res.json({ company: companyView(company) })
}
