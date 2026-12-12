import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { parse } from "../../../../../../../lib/admission"
import { copyMessage } from "../../../../../../../lib/chat-mail"
import { chatParticipant } from "../../../../../../../lib/company-chat"
import { portalDb } from "../../../../../../../lib/portal-db"

const schema = z.object({ id: z.string().max(100), recipients: z.array(z.string().max(100)).min(1).max(100),
  request_id: z.string().uuid() }).strict()

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const viewer = await chatParticipant(req, true)
  const { id, recipients, request_id } = parse(schema, req.body)
  await copyMessage(portalDb(req.scope), viewer, id, recipients, request_id)
  res.status(202).json({ queued: true })
}
