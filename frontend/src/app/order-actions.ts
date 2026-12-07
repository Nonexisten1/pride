"use server"

import { notFound, redirect } from "next/navigation"
import { portal, PortalError, session, type CustomerAccount } from "../lib/portal"
import { minimumOrderKopecks, rub } from "../lib/orders"
import type { Order } from "../lib/orders"
import { orderDraftKey } from "../lib/order-draft-key"

export async function placeOrder(storageKey: string, _state: { error?: string; orderId?: string }, form: FormData): Promise<{ error?: string; orderId?: string }> {
  const token = await session("customer")
  if (!token) redirect("/login")
  const draft = form.get("draft")
  const invalid = { error: "Проверьте состав заявки." }
  if (typeof draft !== "string" || draft.length > 9000) return invalid
  let body: { request_id: string; items: unknown[] }
  try {
    body = JSON.parse(draft)
  } catch {
    return invalid
  }
  if (typeof body?.request_id !== "string" || !Array.isArray(body.items)) return invalid
  try {
    const { member_id } = await portal<CustomerAccount>("/portal/me", { token })
    if (storageKey !== orderDraftKey(member_id)) {
      return { error: "Вы вошли в другой аккаунт. Обновите страницу, чтобы открыть его корзину." }
    }
    const { order } = await portal<{ order: Order }>("/portal/orders", { token, body })
    return { orderId: order.id }
  } catch (error) {
    if (error instanceof PortalError) {
      if ([401, 403].includes(error.status)) redirect("/login")
      if (error.status === 400) return { error: `Проверьте доступность и количество позиций. По актуальным ценам сумма заявки должна быть от ${rub(minimumOrderKopecks)}.` }
      if (error.status === 409) return { error: "Эта заявка уже сохранена с другим составом. Проверьте список заявок перед повторной отправкой." }
    }
    return { error: "Подтверждение не получено. Повторите отправку с тем же составом, чтобы не создать дубликат." }
  }
}

export async function decideProposal(id: string, _state: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (!/^por_[a-z0-9]+$/i.test(id)) notFound()
  const token = await session("customer")
  if (!token) redirect("/login")
  const decision = form.get("decision")
  if (decision !== "accept" && decision !== "reject") return { error: "Выберите решение по предложению." }
  try {
    await portal(`/portal/orders/${id}/proposal`, { token, body: { decision } })
  } catch (error) {
    if (error instanceof PortalError) {
      if ([401, 403].includes(error.status)) redirect("/login")
      if (error.status === 404) notFound()
      if (error.status === 409) return { error: "Предложение уже изменилось. Обновите страницу, чтобы увидеть решение." }
    }
    return { error: "Решение не подтверждено. Попробуйте ещё раз." }
  }
  redirect(`/orders/${id}`)
}

