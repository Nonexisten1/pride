import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { scopedCompany, companyView } from "../../../../../lib/admission"
export async function GET(req: MedusaRequest, res: MedusaResponse) { res.json({ company: companyView(await scopedCompany(req, req.params.id)) }) }
