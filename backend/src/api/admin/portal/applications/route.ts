import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listApplications } from "../../../../lib/applications"
export async function GET(req: MedusaRequest, res: MedusaResponse) { res.json(await listApplications(req)) }
