import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { administrator, parse } from "../../../../lib/admission"
import { mailLog, retryMail } from "../../../../lib/mail-log"
import { portalDb } from "../../../../lib/portal-db"

const filters = z.object({
  event: z.string().max(64).optional(), status: z.string().max(32).optional(), email: z.string().max(254).optional(),
}).strict()

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  await administrator(req)
  const query = parse(filters, req.query)
  res.json({ entries: await mailLog(portalDb(req.scope), query) })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await administrator(req)
  const { id } = parse(z.object({ id: z.string().uuid() }).strict(), req.body)
  const queued = await retryMail(portalDb(req.scope), id)
  res.status(queued ? 202 : 409).json({ queued })
}
