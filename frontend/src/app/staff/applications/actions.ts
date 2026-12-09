"use server"

import { redirect } from "next/navigation"
import { portal, PortalError, session, type Invitation } from "../../../lib/portal"

export type Match = { id: string; inn: string; company_name: string; company_location: string }
const field = (data: FormData, name: string) => String(data.get(name) ?? "")

export async function lookupCompany(inn: string) {
  const token = await session("user")
  if (!token) redirect("/staff/login")
  try {
    return await portal<{ company: Match | null }>(`/admin/portal/applications/lookup?${new URLSearchParams({ inn })}`, { token })
  } catch (error) {
    return { error: error instanceof PortalError && error.status === 400 ? "Проверьте ИНН." : "Не удалось проверить реестр. Попробуйте ещё раз." }
  }
}

type Result = { error?: string; invitation?: Invitation; replace?: boolean }
export async function reviewApplication(id: string, _state: Result, data: FormData): Promise<Result> {
  if (!/^pca_[a-z0-9]+$/i.test(id)) return { error: "Заявка недоступна." }
  const token = await session("user")
  if (!token) redirect("/staff/login")
  const operation = field(data, "operation")
  const base = `/admin/portal/applications/${id}`
  if (operation === "invite") {
    try { return { invitation: await portal<Invitation>(`${base}/invite`, { token, body: { replace: data.has("replace") } }) } }
    catch (error) {
      return error instanceof PortalError && error.status === 409 ? { replace: true } : { error: "Не удалось выдать приглашение. Проверьте, не создан ли уже аккаунт." }
    }
  }
  if (operation !== "rejected" && operation !== "approved") return { error: "Выберите действие." }
  const body = operation === "rejected" ? { status: operation } : {
    status: operation,
    full_name: field(data, "full_name"), phone: field(data, "phone"), position: field(data, "position"),
    company_location: field(data, "company_location"), inn: field(data, "inn"),
    checked_details: data.has("checked_details"), checked_company: data.has("checked_company"),
    company: data.has("company_id") ? { mode: "existing", id: field(data, "company_id") }
      : { mode: "new", name: field(data, "company_name"), location: field(data, "new_location") },
  }
  try { await portal(`${base}/decision`, { token, body }) }
  catch (error) {
    return { error: error instanceof PortalError && error.status === 409
      ? "Данные изменились. Повторите поиск по ИНН или обновите страницу заявки."
      : "Не удалось принять решение. Проверьте поля и подтверждения." }
  }
  redirect(`/staff/applications/${id}`)
}
