"use server"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { clearSession, portal, PortalError, session, signIn } from "../lib/portal"
import type { Invitation, Role } from "../lib/portal"

type State = { error?: string; success?: string; email?: string; replaceEmail?: string; invitation?: Invitation; registered?: boolean }
const field = (data: FormData, name: string) => String(data.get(name) ?? "")
const email = (data: FormData) => field(data, "email").trim().toLowerCase()

function message(error: unknown, invalid: string) {
  if (error instanceof PortalError) {
    if (error.status === 400 || error.status === 409) return invalid
    if ([401, 403, 404].includes(error.status)) return "Доступ закрыт. Проверьте учётную запись или войдите снова."
    if (error.status === 429) return "Слишком много попыток. Попробуйте позже."
  }
  return "Сервис временно недоступен. Попробуйте ещё раз."
}

export async function submitApplication(_state: State, data: FormData): Promise<State> {
  const from = field(data, "callback_from")
  const until = field(data, "callback_until")
  const invalid = "Проверьте ИНН и остальные поля анкеты. Выберите будущее время звонка в будний день с 08:00 до 17:00 по Москве."
  if (!from || !until) return { error: invalid }
  try {
    await portal("/portal/applications", { body: {
      inn: field(data, "inn"), full_name: field(data, "full_name"), company_name: field(data, "company_name"), phone: field(data, "phone"),
      email: email(data), position: field(data, "position"), company_location: field(data, "company_location"),
      callback_from: from, callback_until: until, callback_timezone: field(data, "callback_timezone"),
    } })
    return { success: "Заявка отправлена. Менеджер свяжется с вами по указанному телефону." }
  } catch (error) {
    if (error instanceof PortalError && error.status === 409) return { error: "На этот email уже есть аккаунт.", registered: true }
    return { error: message(error, invalid) }
  }
}

const signInPath = (role: Role) => role === "customer" ? "/login" : "/staff/login"

export async function login(role: Role, _state: State, data: FormData): Promise<State> {
  const address = email(data)
  try {
    await signIn(role, address, field(data, "password"))
  } catch (error) {
    return { email: address, error: error instanceof PortalError && error.status === 401
      ? "Неверный email или пароль." : message(error, "Проверьте email и пароль.") }
  }
  redirect(role === "customer" ? "/account" : "/staff")
}

export async function logout(role: Role) {
  await clearSession(role)
  redirect(signInPath(role))
}

export async function activate(_state: State, data: FormData): Promise<State> {
  const password = field(data, "password")
  if (password !== field(data, "confirmation")) return { error: "Пароли должны совпадать." }
  let address: string
  try {
    const accepted = await portal<{ email: string }>("/portal/invitations/accept", {
      body: { token: field(data, "token"), password },
    })
    address = accepted.email
  } catch (error) {
    return { error: message(error, "Ссылка недействительна или срок её действия истёк. Если пароль уже установлен, войдите в кабинет.") }
  }
  try {
    await signIn("customer", address, password)
  } catch {
    return { success: "Пароль установлен. Войдите с новым паролем.", email: address }
  }
  redirect("/account")
}

export async function companyAction(id: string, _state: State, data: FormData): Promise<State> {
  if (!/^pco_[a-z0-9]+$/i.test(id)) return { error: "Заявка недоступна." }
  const token = await session("user")
  if (!token) redirect("/staff/login")
  const action = field(data, "operation")
  let body: object
  switch (action) {
    case "invite": body = { email: email(data), replace: field(data, "replace") === "true" }; break
    case "disable-member": body = { member_id: field(data, "member_id") }; break
    default: return { error: "Выберите действие." }
  }
  try {
    const result = await portal<Invitation>(`/admin/portal/companies/${id}/${action}`, { token, body })
    if (action === "invite") {
      revalidatePath(`/staff/${id}`)
      return { invitation: result }
    }
  } catch (error) {
    if (action === "invite" && error instanceof PortalError && error.status === 409) {
      return { replaceEmail: email(data) }
    }
    return { error: message(error, action === "invite"
      ? "Приглашение не выдано. Проверьте статус компании и наличие аккаунта на этот email."
      : "Действие недоступно для текущего состояния заявки.") }
  }
  redirect(`/staff/${id}`)
}


export async function suggestCompanyName(inn: string) {
  if (!/^(?:\d{10}|\d{12})$/.test(inn)) return { name: null }
  try { return await portal<{ name: string | null }>("/portal/company-suggestion", { body: { inn } }) }
  catch (error) { return { name: null, invalid: error instanceof PortalError && error.status === 400 } }
}
