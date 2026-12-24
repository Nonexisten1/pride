import { randomUUID } from "node:crypto"
import type { MedusaRequest } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { admission, checkLock, customerAccount, forbidden, invalid, locked, parse } from "./admission"
import { orderVariants, positionsSchema, prepareOrder, sortedPositions, type Position } from "./order-requests"
import { baseRubKopecks } from "./portal-catalog"

const emptyRevision = "00000000-0000-0000-0000-000000000000"
const revision = z.string().uuid()
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("edit"), revision, items: positionsSchema }).strict(),
  z.object({ action: z.literal("import"), draft_id: revision, items: positionsSchema.min(1) }).strict(),
  z.object({ action: z.literal("submit"), revision }).strict(),
])
type CartState = { revision: string; items: Position[]; imported: string[] }

async function state(req: MedusaRequest, id: string): Promise<CartState> {
  const member = await admission(req.scope).retrieveCompanyMember(id)
  return (member.cart_state as CartState | null) ?? { revision: emptyRevision, items: [], imported: [] }
}

async function view(req: MedusaRequest, { revision, items }: CartState) {
  const variants = await orderVariants(req, items)
  return { revision, items: items.map(item => {
    const variant = variants.get(item.variant_id)
    const price = variant?.product?.status === "published" ? baseRubKopecks(variant) : null
    return { ...item, thumbnail: price === null ? null : variant?.product?.thumbnail,
      product_title: variant?.product?.title ?? "Недоступный товар",
      variant_title: variant?.title ?? item.variant_id, unit_amount_kopecks: price ?? 0, available: price !== null }
  }) }
}

export async function readCart(req: MedusaRequest) {
  const { memberId } = await customerAccount(req)
  return view(req, await state(req, memberId))
}

export async function editCart(req: MedusaRequest) {
  const input = parse(schema, req.body)
  const { memberId, company } = await customerAccount(req)
  const service = admission(req.scope)
  return locked(req.scope, `company:${company.id}`, async signal => {
    const current = await customerAccount(req)
    if (current.memberId !== memberId || current.company.id !== company.id) throw forbidden()
    const saved = await state(req, memberId)
    const conflict = async () => ({ conflict: true, cart: await view(req, await state(req, memberId)) })
    if (input.action === "submit") {
      if (saved.revision !== input.revision) {
        const [order] = await service.listOrderRequests({ company_id: current.company.id, request_id: input.revision }, { take: 1 })
        if (order?.items?.cart_member_id === memberId) return { order_id: order.id, cart: await view(req, saved) }
        return { conflict: true, cart: await view(req, saved) }
      }
      if (!saved.items.length) throw invalid("The cart is empty")
      const data = await prepareOrder(req, saved.items)
      const next = { ...saved, revision: randomUUID(), items: [] }
      checkLock(signal)
      const order = await service.createCartOrder(memberId, saved.revision, next, {
        company_id: current.company.id, request_id: saved.revision, ...data,
        items: { ...data.items, cart_member_id: memberId },
      })
      return order ? { order_id: order.id, cart: await view(req, next) } : conflict()
    }
    if (input.action === "edit" && saved.revision !== input.revision) return { conflict: true, cart: await view(req, saved) }
    if (input.action === "import") {
      const [oldOrder] = await service.listOrderRequests({ company_id: current.company.id, request_id: input.draft_id }, { take: 1 })
      const processed = saved.imported.includes(input.draft_id) || Boolean(oldOrder)
      if (processed || saved.items.length) return { imported: false, import_processed: processed, cart: await view(req, saved) }
    }
    const next = { revision: randomUUID(), items: sortedPositions(input.items),
      imported: input.action === "import" ? [...saved.imported, input.draft_id] : saved.imported }
    const cart = await view(req, next)
    checkLock(signal)
    if (!await service.saveCartState(memberId, saved.revision === emptyRevision ? null : saved.revision, next)) return conflict()
    return { cart, imported: input.action === "import", import_processed: input.action === "import" }
  })
}
