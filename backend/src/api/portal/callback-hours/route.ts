import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { callbackHours } from "../../../modules/admission/policy.cjs"
export async function GET(_req: MedusaRequest, res: MedusaResponse) { res.json(callbackHours()) }
