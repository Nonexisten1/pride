import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { suggestCompany } from "../../../lib/applications"
export async function POST(req: MedusaRequest, res: MedusaResponse) { res.json(await suggestCompany(req)) }
