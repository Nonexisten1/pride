import type { MedusaRequest } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { admission, checkLock, customerAccount, invalid, locked, parse } from "./admission"

const MAX_FAVORITES = 5000
const productId = z.string().max(128).regex(/^[a-zA-Z0-9_-]+$/)
const mutation = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("merge"), product_ids: z.array(productId).max(MAX_FAVORITES) }).strict(),
  z.object({ operation: z.literal("set"), product_id: productId, favorite: z.boolean() }).strict(),
])

function favoritesFrom(value: Record<string, unknown> | null) {
  const ids = value?.product_ids
  return new Set<string>(Array.isArray(ids) ? ids.filter(id => productId.safeParse(id).success) : [])
}

export async function readFavorites(req: MedusaRequest) {
  const { memberId } = await customerAccount(req)
  const member = await admission(req.scope).retrieveCompanyMember(memberId)
  return { product_ids: [...favoritesFrom(member.favorite_product_ids)] }
}

export async function changeFavorites(req: MedusaRequest) {
  const { memberId } = await customerAccount(req)
  const input = parse(mutation, req.body)
  return locked(req.scope, `favorites:${memberId}`, async signal => {
    const service = admission(req.scope)
    const member = await service.retrieveCompanyMember(memberId)
    const favorites = favoritesFrom(member.favorite_product_ids)
    const previousSize = favorites.size
    if (input.operation === "merge") {
      for (const id of input.product_ids) favorites.add(id)
    } else if (input.favorite) {
      favorites.add(input.product_id)
    } else {
      favorites.delete(input.product_id)
    }
    if (favorites.size > MAX_FAVORITES) throw invalid("Too many favorites")
    const product_ids = [...favorites]
    checkLock(signal)
    if (favorites.size !== previousSize) {
      await service.updateCompanyMembers({ id: memberId, favorite_product_ids: { product_ids } })
    }
    return { product_ids }
  })
}
