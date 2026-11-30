import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { admission, staffFor, companyView, parse, pageSchema } from "../../../../lib/admission"
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const staff = await staffFor(req)
  const { limit, offset, email } = parse(pageSchema, req.query)
  const [companies, count] = await admission(req.scope).listAndCountCompanies({
    ...(staff.role === "manager" ? { manager_id: staff.user_id } : {}), ...(email ? { email } : {}),
  }, { take: limit, skip: offset, order: { created_at: "DESC" } })
  res.json({ companies: companies.map(companyView), count, limit, offset })
}
