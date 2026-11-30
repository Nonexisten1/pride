import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { admission, administrator, parse, upsertStaff } from "../../../../lib/admission"

const staffPage = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(100),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict()

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  await administrator(req)
  const { limit, offset } = parse(staffPage, req.query)
  const [staff, count] = await admission(req.scope).listAndCountStaffMembers({}, {
    take: limit, skip: offset, order: { id: "ASC" },
  })
  res.json({ staff, count })
}
export async function POST(req: MedusaRequest, res: MedusaResponse) { res.json({ staff: await upsertStaff(req) }) }
