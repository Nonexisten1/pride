"use server"

import { orderDraftKey } from "../../lib/order-draft-key"
import { minimumOrderKopecks, rub, type OrderLine } from "../../lib/orders"
import { portal, PortalError, session, type CustomerAccount } from "../../lib/portal"

export type Cart = { revision: string; items: (OrderLine & { available: boolean; thumbnail?: string | null })[] }
type Position = Pick<OrderLine, "variant_id" | "quantity">
export type CartCommand = { action: "edit"; revision: string; items: Position[] } |
  { action: "import"; draft_id: string; items: Position[] } | { action: "submit"; revision: string }
type CartResult = { cart?: Cart; error?: string; order_id?: string; conflict?: boolean; import_processed?: boolean }
const signIn = { error: "Войдите в личный кабинет, чтобы открыть корзину." }

export async function cartAction(key: string, command?: CartCommand): Promise<CartResult> {
  const token = await session("customer")
  if (!token) return signIn
  try {
    const account = await portal<CustomerAccount>("/portal/me", { token })
    if (key !== orderDraftKey(account.member_id)) return { error: "Вы вошли в другой аккаунт. Обновите страницу." }
    const result = await portal<CartResult>("/portal/cart", { token, body: command })
    if (result.conflict) return { ...result, error: "Корзина изменилась. Проверьте позиции и повторите действие." }
    return result
  } catch (error) {
    if (error instanceof PortalError && [401, 403].includes(error.status)) return signIn
    if (error instanceof PortalError && error.status === 400) {
      return { error: `Проверьте доступность и количество позиций. Минимальная сумма — ${rub(minimumOrderKopecks)}.` }
    }
    return { error: "Сервер не подтвердил действие. Попробуйте ещё раз." }
  }
}
