import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { companyAction } from "../../../../../../lib/admission"
export async function POST(req: MedusaRequest, res: MedusaResponse) { res.json(await companyAction(req, req.params.id, req.params.action)) }
