"use server"

import { notFound, redirect } from "next/navigation"
import { portal, PortalError, session } from "../../../lib/portal"

export async function grantManager(_state: { error?: string }, data: FormData): Promise<{ error?: string }> {
  const token = await session("user")
  if (!token) redirect("/staff/login")
  const value = data.get("email")
  const email = typeof value === "string" ? value.trim() : ""
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Укажите email сотрудника." }

  try {
    const query = new URLSearchParams({ email, limit: "1", fields: "id,email" })
    const { users } = await portal<{ users: { id: string; email: string }[] }>(`/admin/users?${query}`, { token })
    const user = users.find(candidate => candidate.email === email)
    if (!user) return { error: "Учётная запись с таким email не найдена. Сначала добавьте пользователя в Medusa." }
    await portal("/admin/portal/staff", { token, body: { user_id: user.id, role: "manager", create_only: true } })
  } catch (error) {
    if (error instanceof PortalError) {
      if (error.status === 401) redirect("/staff/login")
      if (error.status === 403) notFound()
      if (error.status === 409) return { error: "У этой учётной записи уже есть другая роль." }
    }
    return { error: "Не удалось выдать роль. Попробуйте ещё раз." }
  }
  redirect("/staff/team")
}

