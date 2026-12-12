import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { customerAccount, forbidden, parse, staffFor } from "./admission"
import { portalDb } from "./portal-db"

const buyer = z.object({ all_orders: z.boolean(), muted: z.array(z.enum([
  "chat", "order_chat", "submitted", "proposal", "accepted", "rejected", "confirmed", "paid", "shipped", "documents_sent",
])).max(10) }).strict()
const manager = z.object({ all_orders: z.literal(false), muted: z.array(z.enum([
  "chat", "order_chat", "application", "submitted", "accepted", "rejected",
])).max(6) }).strict()

export function subscription(staff: boolean, update: boolean) {
  return async (req: MedusaRequest, res: MedusaResponse) => {
    let owner_id: string
    if (staff) {
      const employee = await staffFor(req)
      if (employee.role !== "manager") throw forbidden()
      owner_id = employee.id
    } else {
      owner_id = (await customerAccount(req)).memberId
    }
    const table = portalDb(req.scope)("portal_subscription")
    if (update) {
      const settings = parse(staff ? manager : buyer, req.body)
      await table.insert({ owner_id, ...settings }).onConflict("owner_id").merge()
      res.json(settings)
      return
    }
    const saved = await table.where({ owner_id }).first()
    res.json({ all_orders: saved?.all_orders ?? false, muted: saved?.muted ?? [] })
  }
}
