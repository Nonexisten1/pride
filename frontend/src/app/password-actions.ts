"use server"

import { redirect } from "next/navigation"
import { clearSession, portalResponse, PortalError, session, type Role } from "../lib/portal"

type State = { error?: string; success?: string }
const field = (data: FormData, name: string) => String(data.get(name) ?? "")
const loginPath = (role: Role) => role === "user" ? "/staff/login" : "/login"
const confirmationError = "Пароли должны совпадать и содержать от 12 до 128 символов."
const validPassword = (data: FormData, password: string) => password.length >= 12 && password.length <= 128 && password === field(data, "confirmation")

export async function changeAccountPassword(role: Role, _state: State, data: FormData): Promise<State> {
  if (role !== "user" && role !== "customer") return { error: "Не удалось сменить пароль." }
  const token = await session(role)
  if (!token) redirect(loginPath(role))
  const password = field(data, "password")
  if (!validPassword(data, password)) return { error: confirmationError }
  try {
    await portalResponse(role === "user" ? "/admin/portal/password/change" : "/portal/password/change", { token, body: {
      current_password: field(data, "current_password"), password, confirmation: field(data, "confirmation"),
    } })
  } catch (error) {
    if (error instanceof PortalError && error.status === 401) redirect(loginPath(role))
    return { error: error instanceof PortalError && error.status === 400 ? "Текущий пароль не подходит." : "Не удалось сменить пароль. Попробуйте позже." }
  }
  await clearSession(role)
  redirect(`${loginPath(role)}?password=changed`)
}

export async function requestAccountPassword(role: Role, _state: State, data: FormData): Promise<State> {
  const email = field(data, "email").trim()
  if (!email || email.length > 254) return { error: "Укажите email для входа." }
  try {
    await portalResponse("/portal/password/request", { body: { email, actor: role } })
  } catch (error) {
    return { error: error instanceof PortalError && error.status === 400 ? "Проверьте email." : "Не удалось отправить запрос. Попробуйте позже." }
  }
  return { success: "Если для этого адреса доступно восстановление, мы отправим письмо." }
}

export async function resetAccountPassword(_state: State, data: FormData): Promise<State> {
  const role = field(data, "actor")
  const token = field(data, "token")
  const password = field(data, "password")
  const linkError = "Ссылка недействительна или устарела. Запросите новую."
  if ((role !== "user" && role !== "customer") || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) || token.length > 4096) return { error: linkError }
  if (!validPassword(data, password)) return { error: confirmationError }
  try {
    await portalResponse(`/auth/${role}/emailpass/update`, { token, body: { password } })
  } catch (error) {
    return { error: error instanceof PortalError && [400, 401, 403].includes(error.status) ? linkError : "Не удалось установить пароль. Попробуйте позже." }
  }
  await clearSession(role)
  redirect(`${loginPath(role)}?password=changed`)
}
