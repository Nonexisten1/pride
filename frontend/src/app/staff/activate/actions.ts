"use server"

import { portal, PortalError } from "../../../lib/portal"

export async function activateManager(_state: { email?: string; error?: string }, data: FormData): Promise<{ email?: string; error?: string }> {
  const password = data.get("password")
  const confirmation = data.get("confirmation")
  if (password !== confirmation) return { error: "Пароли должны совпадать." }
  try {
    return await portal<{ email: string }>("/portal/staff-invitations/accept", { body: {
      token: data.get("token"),
      first_name: data.get("first_name"),
      last_name: data.get("last_name"),
      password,
      confirmation,
    } })
  } catch (error) {
    if (error instanceof PortalError && error.status === 400) {
      return { error: "Не удалось принять приглашение. Проверьте введённые данные и срок ссылки." }
    }
    return { error: "Не удалось активировать доступ. Попробуйте ещё раз." }
  }
}

export async function previewManagerInvitation(token: string): Promise<{ email?: string; error?: string }> {
  try {
    return await portal<{ email: string }>("/portal/staff-invitations", { body: { token } })
  } catch (error) {
    return { error: error instanceof PortalError && error.status === 400
      ? "Ссылка недействительна или срок её действия истёк. Запросите новое приглашение у администратора."
      : "Не удалось проверить приглашение. Обновите страницу." }
  }
}
