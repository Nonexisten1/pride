import { issueInvitation } from "./invitation-outbox"
import { createHash } from "node:crypto"
import type { MedusaRequest } from "@medusajs/framework/http"
import type { IAuthModuleService, IUserModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import { acceptSchema, admission, administrator, checkLock, invalid, locked, parse } from "./admission"
import { tokenHash } from "../modules/admission/policy.cjs"

const adminInput = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  operation: z.enum(["lookup", "issue", "replace", "revoke", "grant"]),
  invitation_id: z.string().optional(),
  expires_at: z.string().optional(),
  user_id: z.string().optional(),
}).strict()
const name = z.string().trim().min(1).max(100)
const activation = acceptSchema.extend({
  first_name: name,
  last_name: name,
  confirmation: z.string().min(12).max(128),
}).refine(input => input.password === input.confirmation)
const findUser = async (users: IUserModuleService, email: string) => {
  // Medusa passes MikroORM operators through, but the public filter type only declares exact email values.
  const filter = { $ilike: email.replace(/[\\%_]/g, "\\$&") }
  const matches = await users.listUsers({ email: filter as unknown as string }, { take: 2 })
  if (matches.length > 1) throw invalid("Multiple staff accounts use this email")
  return matches[0]
}
const isLive = (invitation: { token_hash: string | null; expires_at: Date }) =>
  Boolean(invitation.token_hash) && new Date(invitation.expires_at).getTime() > Date.now()

export async function manageStaffInvitation(req: MedusaRequest) {
  await administrator(req)
  const { email, operation, invitation_id, expires_at: expectedExpiry, user_id } = parse(adminInput, req.body)

  return locked(req.scope, "staff", async signal => {
    await administrator(req)
    const service = admission(req.scope)
    const users = req.scope.resolve<IUserModuleService>(Modules.USER)
    const user = await findUser(users, email)
    const [invitation] = await service.listStaffInvitations({ email }, { take: 1 })
    if (user) {
      const [staff] = await service.listStaffMembers({ user_id: user.id }, { take: 1 })
      if (staff) return { email, status: staff.role }
      if (operation !== "grant") return { email, status: "unassigned", user_id: user.id }
      if (user.id !== user_id) throw invalid("Confirm the current staff account")
      checkLock(signal)
      await service.createStaffMembers({ user_id: user.id, role: "manager" })
      return { email, status: "manager" }
    }
    const pending = invitation && isLive(invitation)
    const view = pending
      ? { email, status: "pending", expires_at: invitation.expires_at, invitation_id: invitation.id }
      : { email, status: invitation?.token_hash ? "expired" : "new", invitation_id: invitation?.id, expires_at: invitation?.expires_at }
    if (operation === "lookup" || operation === "grant" || (operation === "issue" && invitation?.token_hash)) return view
    if (operation === "revoke" || operation === "replace") {
      if (!invitation?.token_hash || invitation.id !== invitation_id ||
        new Date(invitation.expires_at).toISOString() !== expectedExpiry) throw invalid("Refresh the invitation before updating it")
      if (operation === "revoke") {
        checkLock(signal)
        await service.updateStaffInvitations({ id: invitation.id, token_hash: null })
        return { email, status: "revoked" }
      }
    }
    const auth = req.scope.resolve<IAuthModuleService>(Modules.AUTH)
    if ((await auth.listProviderIdentities({ provider: "emailpass", entity_id: email }, { take: 1 })).length) {
      return { email, status: "email_in_use" }
    }
    const expires_at = new Date(Date.now() + 72 * 3600000)
    const { token, id } = await issueInvitation(service, "manager", email, (hash, context) => {
      checkLock(signal)
      const data = { token_hash: hash, expires_at }
      return invitation ? service.updateStaffInvitations({ id: invitation.id, ...data }, context)
        : service.createStaffInvitations({ email, ...data }, context)
    })
    return { email, status: "pending", token, expires_at, invitation_id: id }
  })
}

async function activeStaffInvitation(req: MedusaRequest, hash: string) {
  const [invitation] = await admission(req.scope).listStaffInvitations({ token_hash: hash }, { take: 1 })
  if (!invitation || !isLive(invitation)) throw invalid("Invitation is invalid or expired")
  return invitation
}

export async function previewStaffInvitation(req: MedusaRequest) {
  const { token } = parse(acceptSchema.pick({ token: true }), req.body)
  const { email } = await activeStaffInvitation(req, tokenHash(token))
  return { email }
}

export async function acceptStaffInvitation(req: MedusaRequest) {
  const input = parse(activation, req.body)
  const service = admission(req.scope)
  const hash = tokenHash(input.token)
  const candidate = await activeStaffInvitation(req, hash)
  const emailKey = createHash("sha256").update(candidate.email).digest("hex")
  return locked(req.scope, "staff", staffSignal => locked(req.scope, `email:${emailKey}`, async emailSignal => {
    const invitation = await service.retrieveStaffInvitation(candidate.id)
    if (invitation.token_hash !== hash || !isLive(invitation)) throw invalid("Invitation is invalid or expired")
    const check = () => {
      checkLock(staffSignal)
      checkLock(emailSignal)
    }
    const { email } = invitation
    const users = req.scope.resolve<IUserModuleService>(Modules.USER)
    if (await findUser(users, email)) throw invalid("A staff account already exists")
    const auth = req.scope.resolve<IAuthModuleService>(Modules.AUTH)
    check()
    if ((await auth.listProviderIdentities({ provider: "emailpass", entity_id: email }, { take: 1 })).length) {
      throw invalid("Email is already registered")
    }
    check()
    const registration = await auth.register("emailpass", { body: { email, password: input.password } })
    if (!registration.success || !registration.authIdentity) throw invalid("Could not register the account")

    const authId = registration.authIdentity.id
    let userId: string | undefined
    let cleared = false
    try {
      check()
      const { result } = await createUserAccountWorkflow(req.scope).run({ input: {
        authIdentityId: authId,
        userData: { email, first_name: input.first_name, last_name: input.last_name },
      } })
      userId = result.id
      check()
      await service.updateStaffInvitations({ id: invitation.id, token_hash: null })
      cleared = true
      check()
      await service.createStaffMembers({ user_id: userId, role: "manager" })
    } catch (error) {
      await auth.deleteAuthIdentities([authId])
      if (userId) await users.deleteUsers([userId])
      if (cleared) await service.updateStaffInvitations({ id: invitation.id, token_hash: hash })
      throw error
    }
    return { email }
  }))
}
