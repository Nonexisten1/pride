import type { AuthContext, MedusaRequest } from "@medusajs/framework/http"
import type { IAuthModuleService, MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { actor, admission, checkLock, customerAccount, forbidden, locked, parse, staffFor } from "./admission"

export const passwordValue = z.string().min(12).max(128)
const resetBody = z.object({ password: passwordValue }).strict()
const changeBody = resetBody.extend({ current_password: z.string().min(1).max(128), confirmation: passwordValue })
  .refine(body => body.password === body.confirmation)
export const resetPasswordBody = (body: unknown) => parse(resetBody, body)
const authOf = (scope: MedusaContainer) => scope.resolve<IAuthModuleService>(Modules.AUTH)
const unauthorized = () => new MedusaError(MedusaError.Types.UNAUTHORIZED, "Please sign in again")

export async function checkPasswordSession(scope: MedusaContainer, context?: AuthContext | null) {
  if (!context?.auth_identity_id) return
  const identity = await authOf(scope).retrieveAuthIdentity(context.auth_identity_id).catch(error => {
    if (error?.type === MedusaError.Types.NOT_FOUND) throw unauthorized()
    throw error
  })
  if (identity.app_metadata?.pride_password_generation !== context.app_metadata?.pride_password_generation) throw unauthorized()
}

export async function changePassword(req: MedusaRequest) {
  const context = actor(req)
  if (context?.actor_type === "customer") await customerAccount(req)
  else await staffFor(req)
  const body = parse(changeBody, req.body)
  const auth = authOf(req.scope)
  await locked(req.scope, `password:${context.auth_identity_id}`, async signal => {
    await checkPasswordSession(req.scope, context)
    const [identity] = await auth.listProviderIdentities({ provider: "emailpass", auth_identity_id: context.auth_identity_id }, { take: 1 })
    if (!identity) throw forbidden()
    const verified = await auth.authenticate("emailpass", {
      body: { email: identity.entity_id, password: body.current_password },
    })
    if (!verified.success || verified.authIdentity?.id !== context.auth_identity_id) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Incorrect current password")
    }
    checkLock(signal)
    const changed = await auth.updateProvider("emailpass", { entity_id: identity.entity_id, password: body.password })
    if (!changed.success) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Could not change password")
  })
}

export async function resetRecipient(scope: MedusaContainer, type: "customer" | "user", email: string) {
  const auth = authOf(scope)
  const [provider] = await auth.listProviderIdentities({ provider: "emailpass", entity_id: email }, { take: 1 })
  if (!provider?.auth_identity_id) return null
  const identity = await auth.retrieveAuthIdentity(provider.auth_identity_id)
  const id = identity.app_metadata?.[`${type}_id`]
  if (typeof id !== "string") return null
  const service = admission(scope)
  if (type === "user") {
    const [staff] = await service.listStaffMembers({ user_id: id }, { take: 1 })
    return staff?.role === "manager" ? id : null
  }
  const [member] = await service.listCompanyMembers({ customer_id: id, disabled_at: null }, { take: 1 })
  if (!member) return null
  const [company] = await service.listCompanies({ id: member.company_id, status: "approved" }, { take: 1 })
  return company ? id : null
}
