import "server-only"
import { cookies } from "next/headers"
import { portalUrl } from "./portal-url"

export type Role = "customer" | "user"

export type Company = {
  id: string
  inn?: string | null
  email: string
  company_name: string
  full_name: string
  phone: string
  position: string
  company_location: string
  callback_moscow_from: string
  callback_moscow_until: string
  status: "pending" | "approved" | "rejected"
}

export type Member = {
  id: string
  email: string
  status: "invited" | "active" | "disabled"
  expires_at: string | null
}

export type CustomerAccount = {
  company: Pick<Company, "id" | "company_name" | "company_location" | "inn">
  email: string
  member_id: string
  contact?: Pick<Company, "full_name" | "position" | "phone"> | null
}

export type Invitation = { token: string; email: string; expires_at: string }

export class PortalError extends Error {
  constructor(readonly status: number) {
    super(`Portal returned ${status}`)
  }
}

export function portalUnavailable(error: unknown) {
  return error instanceof PortalError && (error.status === 429 || error.status >= 500) ||
    error instanceof TypeError || error instanceof DOMException && error.name === "TimeoutError"
}

export async function portalResponse(path: string, options: { token?: string; body?: object } = {}) {
  const response = await fetch(portalUrl(path, process.env.MEDUSA_URL ?? "http://127.0.0.1:9000"), {
    method: options.body ? "POST" : "GET",
    body: options.body ? JSON.stringify(options.body) : undefined,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new PortalError(response.status)
  return response
}

export async function portal<T>(path: string, options: { token?: string; body?: object } = {}): Promise<T> {
  return (await portalResponse(path, options)).json()
}

const cookieName = (role: Role) => `pride_${role}`
export const session = async (role: Role) => (await cookies()).get(cookieName(role))?.value

export async function signIn(role: Role, email: string, password: string) {
  const { token } = await portal<{ token: string }>(`/auth/${role}/emailpass`, { body: { email, password } })
  if (!token) throw new PortalError(401)
  await portal(role === "customer" ? "/portal/me" : "/admin/portal/companies?limit=1", { token })
  const jar = await cookies()
  jar.set(cookieName(role), token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/",
  })
}

export async function clearSession(role: Role) {
  const jar = await cookies()
  jar.delete(cookieName(role))
}

