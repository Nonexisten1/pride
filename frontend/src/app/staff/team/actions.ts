"use server"

import { revalidatePath } from "next/cache"
import { notFound, redirect } from "next/navigation"
import { portal, PortalError, session } from "../../../lib/portal"

type InvitationState = {
  error?: string
  email?: string
  status?: "new" | "unassigned" | "pending" | "expired" | "revoked" | "manager" | "administrator" | "email_in_use"
  token?: string
  expires_at?: string
  invitation_id?: string
  user_id?: string
}

export async function grantManager(_state: InvitationState, data: FormData): Promise<InvitationState> {
  const token = await session("user")
  if (!token) redirect("/staff/login")
  try {
    const operation = data.get("operation") || "lookup"
    const result = await portal<InvitationState>("/admin/portal/staff/invitations", { token, body: {
      operation,
      email: data.get("email"),
      invitation_id: data.get("invitation_id") ?? undefined,
      expires_at: data.get("expires_at") ?? undefined,
      user_id: data.get("user_id") ?? undefined,
    } })
    if (operation !== "lookup") revalidatePath("/staff/team")
    return result
  } catch (error) {
    if (error instanceof PortalError && error.status === 401) redirect("/staff/login")
    if (error instanceof PortalError && error.status === 403) notFound()
    return { error: "Не удалось выполнить действие. Проверьте email и повторите попытку." }
  }
}
