"use server"

import { notFound, redirect } from "next/navigation"
import { portal, PortalError, session } from "../lib/portal"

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

