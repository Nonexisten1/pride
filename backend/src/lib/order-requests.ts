import type { MedusaRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { actor, admission, customerCompany, checkLock, forbidden, invalid, locked, parse, staffAuthorEmails, staffFor } from "./admission"
import { baseRubKopecks, variantPriceFields } from "./portal-catalog"

export const positionsSchema = z.array(z.object({
  variant_id: z.string().min(1).max(100), quantity: z.number().int().min(1).max(10000),
}).strict()).max(50)
const inputSchema = z.object({ request_id: z.string().uuid(), items: positionsSchema.min(1) }).strict()
const proposalSchema = z.object({ items: positionsSchema.min(1) }).strict()
const decisionSchema = z.object({ decision: z.enum(["accept", "reject"]) }).strict()
const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict()

const buyerPagination = pagination.extend({ view: z.enum(["active", "archive"]).optional() })

export type Position = { variant_id: string; quantity: number }
type Snapshot = Position & { product_title: string; variant_title: string; unit_amount_kopecks: number }
type Proposal = {
  items: Snapshot[]
  total_kopecks: number
  author_id: string
  proposed_at: string
  status: "pending" | "accepted" | "rejected"
  decided_at: string | null
  decided_by: string | null
}
type CatalogVariant = Parameters<typeof baseRubKopecks>[0] & {
  id: string
  title: string
  product?: { title: string; status: string; thumbnail: string | null }
}
const notFound = () => new MedusaError(MedusaError.Types.NOT_FOUND, "Order request not found")
const conflict = (message: string) => new MedusaError(MedusaError.Types.CONFLICT, message)

export function sortedPositions(items: Position[]) {
  const sorted = [...items].sort((a, b) => a.variant_id.localeCompare(b.variant_id))
  if (new Set(sorted.map(item => item.variant_id)).size !== sorted.length) throw invalid("Duplicate variants are not allowed")
  return sorted
}

function samePositions(left: Position[], right: Position[]) {
  return left.length === right.length && left.every((line, i) =>
    line.variant_id === right[i].variant_id && line.quantity === right[i].quantity)
}

function amountOf(lines: Snapshot[]) {
  const total = lines.reduce((sum, line) => sum + line.quantity * line.unit_amount_kopecks, 0)
  if (!Number.isSafeInteger(total)) throw invalid("Request amount is too large")
  return total
}

const statusLabels = {
  submitted: "Заявка отправлена",
  confirmed: "Заказ создан",
  paid: "Оплачен",
  shipped: "Отправлен",
} as const

function orderView<T extends { items: unknown; total_kopecks: unknown; proposal?: unknown; status: keyof typeof statusLabels }>(order: T) {
  const { items, total_kopecks, proposal: saved, ...rest } = order
  const original = (items as { lines: Snapshot[] }).lines
  const proposal = (saved ?? null) as Proposal | null
  const effective = new Map(original.map(line => [line.variant_id, line]))
  if (proposal?.status === "accepted") {
    for (const line of proposal.items) {
      const base = effective.get(line.variant_id)
      effective.set(line.variant_id, base ? { ...base, quantity: base.quantity + line.quantity } : line)
    }
  }
  return { ...rest, status_label: statusLabels[order.status], currency_code: "rub",
    items: original, total_kopecks: Number(total_kopecks), proposal,
    effective_items: [...effective.values()],
    effective_total_kopecks: Number(total_kopecks) + (proposal?.status === "accepted" ? proposal.total_kopecks : 0) }
}

export async function orderVariants(req: MedusaRequest, items: Position[]) {
  if (!items.length) return new Map<string, CatalogVariant>()
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product_variant",
    fields: ["id", "title", "product.title", "product.status", "product.thumbnail", ...variantPriceFields],
    filters: { id: items.map(item => item.variant_id) },
  })
  return new Map((data as unknown as CatalogVariant[]).map(variant => [variant.id, variant]))
}

async function catalogSnapshots(req: MedusaRequest, items: Position[], initial?: ReadonlyMap<string, Snapshot>): Promise<Snapshot[]> {
  const variants = await orderVariants(req, items)
  return items.map(item => {
    const variant = variants.get(item.variant_id)
    if (!variant || variant.product?.status !== "published") throw invalid("A requested variant is unavailable")
    const original = initial?.get(item.variant_id)
    if (original) return { ...original, quantity: item.quantity }
    const kopecks = baseRubKopecks(variant)
    if (kopecks === null) {
      throw invalid("A requested variant has no unambiguous base RUB price")
    }
    return { ...item, product_title: variant.product.title, variant_title: variant.title, unit_amount_kopecks: kopecks }
  })
}

const minimumOrderKopecks = 15_000_000

export async function prepareOrder(req: MedusaRequest, items: Position[]) {
  const lines = await catalogSnapshots(req, items)
  const total_kopecks = amountOf(lines)
  if (total_kopecks < minimumOrderKopecks) throw invalid("Minimum request amount is 150000 RUB")
  return { items: { lines }, total_kopecks }
}

export async function submitOrder(req: MedusaRequest) {
  const input = parse(inputSchema, req.body)
  const company = await customerCompany(req)
  const items = sortedPositions(input.items)
  return locked(req.scope, `company:${company.id}`, async signal => {
    const current = await customerCompany(req)
    if (current.id !== company.id) throw forbidden()
    const service = admission(req.scope)
    const [existing] = await service.listOrderRequests({ company_id: company.id, request_id: input.request_id }, { take: 1 })
    if (existing) {
      const order = orderView(existing)
      if (!samePositions(order.items, items)) throw conflict("Request ID already used for other positions")
      return { order, created: false }
    }

    const data = await prepareOrder(req, items)
    checkLock(signal)
    const order = await service.createOrderRequests({ author_id: actor(req).actor_id, company_id: company.id, request_id: input.request_id, ...data })
    return { order: orderView(order), created: true }
  })
}

export async function listOrders(req: MedusaRequest, staff: boolean) {
  const { limit, offset, view } = staff
    ? { ...parse(pagination, req.query), view: undefined }
    : parse(buyerPagination, req.query)
  const service = admission(req.scope)
  if (staff) await staffFor(req)
  const filter = staff ? {} : { company_id: (await customerCompany(req)).id,
    ...(view && { received_at: view === "active" ? null : { $ne: null } }) }
  const [rows, count] = await service.listAndCountOrderRequests(filter, {
    take: limit, skip: offset, order: { created_at: "DESC", id: "DESC" },
  })
  const orders = rows.map(orderView)
  if (staff || !orders.length) return { orders, count, limit, offset }

  const ids = new Set(orders.flatMap(order => order.effective_items.map(item => item.variant_id)))
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product_variant", fields: ["id", "product.thumbnail", "product.status"], filters: { id: [...ids] },
  })
  const photos = new Map(data.map(({ id, product }) => [id, product?.status === "published" ? product.thumbnail : null]))
  const cards = orders.map(order => ({ ...order,
    effective_items: order.effective_items.map(item => ({ ...item, thumbnail: photos.get(item.variant_id) ?? null })),
  }))
  return { orders: cards, count, limit, offset }
}

export async function readOrder(req: MedusaRequest, staff: boolean) {
  const service = admission(req.scope)
  const order = await service.retrieveOrderRequest(req.params.id)
  if (staff) await staffFor(req)
  else if (order.company_id !== (await customerCompany(req)).id) throw notFound()
  return orderView(order)
}

const steps = {
  confirm: { before: "submitted", after: "confirmed", at: "confirmed_at", by: "confirmed_by" },
  pay: { before: "confirmed", after: "paid", at: "paid_at", by: "paid_by" },
  ship: { before: "paid", after: "shipped", at: "shipped_at", by: "shipped_by" },
} as const

export async function managerForApprovedCompany(req: MedusaRequest, companyId: string) {
  const member = await staffFor(req)
  if (member.role !== "manager") throw forbidden()
  const company = await admission(req.scope).retrieveCompany(companyId)
  if (company.status !== "approved") throw notFound()
  return member
}

export async function proposeAdditions(req: MedusaRequest) {
  const service = admission(req.scope)
  const candidate = await service.retrieveOrderRequest(req.params.id)
  return locked(req.scope, `company:${candidate.company_id}`, async signal => {
    const member = await managerForApprovedCompany(req, candidate.company_id)
    const items = sortedPositions(parse(proposalSchema, req.body).items)
    const order = orderView(await service.retrieveOrderRequest(candidate.id))
    if (order.proposal) {
      if (order.proposal.author_id === member.user_id && samePositions(order.proposal.items, items)) return order
      throw conflict("This request already has a proposal")
    }
    if (order.status !== "submitted") throw conflict("Propose additions before order confirmation")
    const initial = new Map(order.items.map(line => [line.variant_id, line]))
    const newItems = items.filter(item => !initial.has(item.variant_id))
    if (initial.size + newItems.length > 50 || items.some(item =>
      item.quantity + (initial.get(item.variant_id)?.quantity ?? 0) > 10000)) {
      throw invalid("The resulting order exceeds the position or quantity limit")
    }
    const lines = await catalogSnapshots(req, items, initial)
    const total = amountOf(lines)
    if (!Number.isSafeInteger(order.total_kopecks + total)) throw invalid("Request amount is too large")
    const proposal: Proposal = { items: lines, total_kopecks: total, author_id: member.user_id,
      proposed_at: new Date().toISOString(), status: "pending", decided_at: null, decided_by: null }
    checkLock(signal)
    return orderView(await service.updateOrderRequests({ id: order.id, proposal }))
  })
}

export async function decideAdditions(req: MedusaRequest) {
  const company = await customerCompany(req)
  const service = admission(req.scope)
  const candidate = await service.retrieveOrderRequest(req.params.id)
  if (candidate.company_id !== company.id) throw notFound()
  const { decision } = parse(decisionSchema, req.body)
  return locked(req.scope, `company:${company.id}`, async signal => {
    if ((await customerCompany(req)).id !== company.id) throw notFound()
    const order = orderView(await service.retrieveOrderRequest(candidate.id))
    if (!order.proposal) throw notFound()
    const status = decision === "accept" ? "accepted" : "rejected"
    if (order.proposal.status === status) return order
    if (order.status !== "submitted" || order.proposal.status !== "pending") throw conflict("Proposal is no longer pending")
    checkLock(signal)
    return orderView(await service.updateOrderRequests({ id: order.id, proposal: {
      ...order.proposal, status, decided_at: new Date().toISOString(), decided_by: actor(req).actor_id,
    } }))
  })
}

export async function recordOrderAction(req: MedusaRequest, action: keyof typeof steps | "documents-sent") {
  const service = admission(req.scope)
  const candidate = await service.retrieveOrderRequest(req.params.id)
  return locked(req.scope, `company:${candidate.company_id}`, async signal => {
    const member = await managerForApprovedCompany(req, candidate.company_id)
    const order = await service.retrieveOrderRequest(candidate.id)
    checkLock(signal)
    const now = new Date()
    if (action === "documents-sent") {
      if (order.documents_sent_at) return orderView(order)
      if (order.status === "submitted") throw new MedusaError(MedusaError.Types.CONFLICT, "Confirm the order before recording document delivery")
      return orderView(await service.updateOrderRequests({
        id: order.id, documents_sent_at: now, documents_sent_by: member.user_id,
      }))
    }
    const step = steps[action]
    if (order[step.at]) return orderView(order)
    if (order.status !== step.before) throw new MedusaError(MedusaError.Types.CONFLICT, "Order actions must follow the status sequence")
    if (action === "confirm" && orderView(order).proposal?.status === "pending") throw conflict("Customer decision is required")
    return orderView(await service.updateOrderRequests({
      id: order.id, status: step.after, [step.by]: member.user_id, [step.at]: now,
    }))
  })
}

const noticeLabels = {
  ...statusLabels, proposal: "Дополнительное предложение отправлено",
  accepted: "Дополнительное предложение принято", rejected: "Дополнительное предложение отклонено",
}
export function orderNoticeText(orderId: string, status: keyof typeof noticeLabels | null) {
  return status
    ? `Заказ ${orderId}: ${noticeLabels[status]}`
    : `Заказ ${orderId}: менеджер отправил документы на рабочую почту`
}

export async function orderMessages(req: MedusaRequest, staff: boolean) {
  const order = await readOrder(req, staff)
  // Project stable messages from the same commit that recorded each action.
  const messages = Object.values(steps).flatMap(step => {
    const date = order[step.at]
    return date ? [{
      id: `${order.id}:${step.after}`, order_id: order.id, kind: "status",
      status: step.after, actor_id: order[step.by], created_at: date,
      text: orderNoticeText(order.id, step.after),
    }] : []
  })
  const documents = order.documents_sent_at ? [{
    id: `${order.id}:documents_sent`, order_id: order.id, kind: "documents_sent",
    actor_id: order.documents_sent_by, created_at: order.documents_sent_at,
    text: orderNoticeText(order.id, null),
  }] : []
  const history = [...messages, ...documents].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
  if (!staff) return history
  const authors = await staffAuthorEmails(req, history.map(message => message.actor_id))
  return history.map(message => ({
    ...message, author_email: message.actor_id ? authors.get(message.actor_id) : undefined,
  }))
}
