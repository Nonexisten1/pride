"use server"

import { notFound, redirect } from "next/navigation"
import { portal, PortalError, session } from "../../../lib/portal"

export async function updateOrder(id: string, _state: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (!/^por_[a-z0-9]+$/i.test(id)) notFound()
  const token = await session("user")
  if (!token) redirect("/staff/login")

  const operation = form.get("operation")
  let body: object = {}
  switch (operation) {
    case "confirm":
    case "pay":
    case "ship":
    case "documents-sent":
      break
    case "proposal": {
      const positions = form.get("positions")
      if (typeof positions !== "string" || positions.length > 9000) return { error: "Проверьте состав предложения." }
      try {
        const items: unknown = JSON.parse(positions)
        if (!Array.isArray(items) || !items.length) return { error: "Добавьте позиции в предложение." }
        body = { items }
      } catch {
        return { error: "Проверьте состав предложения." }
      }
      break
    }
    default:
      return { error: "Выберите действие." }
  }

  try {
    await portal(`/admin/portal/orders/${id}/${operation}`, { token, body })
  } catch (error) {
    if (error instanceof PortalError) {
      if (error.status === 401) redirect("/staff/login")
      if (error.status === 404) notFound()
      if (error.status === 403) return { error: "Изменять заявку может назначенный менеджер." }
      if (error.status === 409) return { error: "Действие недоступно для текущего состояния заявки. Обновите страницу." }
      if (error.status === 400) return { error: "Проверьте наличие цены в рублях и количество выбранных позиций." }
    }
    return { error: "Ответ не получен. Обновите страницу и проверьте статус заявки." }
  }
  redirect(`/staff/orders/${id}`)
}

type Variant = { id: string; title: string; sku: string | null; unit_amount_kopecks: number | null }
type Catalog = { count: number; products: { id: string; title: string; variants: Variant[] }[] }

export async function readProposalCatalog(offset: number): Promise<{ catalog?: Catalog; error?: string }> {
  if (!Number.isInteger(offset) || offset < 0 || offset > 100000) return { error: "Страница недоступна." }
  const token = await session("user")
  if (!token) redirect("/staff/login")
  try {
    return { catalog: await portal<Catalog>(`/admin/portal/catalog?limit=30&offset=${offset}`, { token }) }
  } catch (error) {
    if (error instanceof PortalError && error.status === 401) redirect("/staff/login")
    return { error: "Каталог недоступен. Попробуйте загрузить его ещё раз." }
  }
}

