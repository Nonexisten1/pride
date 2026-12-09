import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getApplication } from "../../../../../lib/applications"
export async function GET(req: MedusaRequest, res: MedusaResponse) { res.json(await getApplication(req, req.params.id)) }
