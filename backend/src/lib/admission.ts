import { randomBytes, createHash } from "node:crypto"
import type { MedusaContainer, IAuthModuleService, ICustomerModuleService, ILockingModule, IUserModuleService } from "@medusajs/framework/types"
import type { MedusaRequest, AuthenticatedMedusaRequest } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { createCustomerAccountWorkflow } from "@medusajs/medusa/core-flows"
import AdmissionService from "../modules/admission/service"
import { ADMISSION_MODULE } from "../modules/admission"
import { validateCallback, tokenHash, wallClock, validateInvitation } from "../modules/admission/policy.cjs"

export const admission = (scope: MedusaContainer) => scope.resolve<AdmissionService>(ADMISSION_MODULE)
export const actor = (req: MedusaRequest) => (req as AuthenticatedMedusaRequest).auth_context
export const invalid = (message: string) => new MedusaError(MedusaError.Types.INVALID_DATA, message)
export const forbidden = () => new MedusaError(MedusaError.Types.FORBIDDEN, "Access denied")
export function parse<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body)
  if (!result.success) throw invalid("Invalid request fields")
  return result.data
}
const text = (max: number) => z.string().trim().min(1).max(max)
export const applicationSchema = z.object({
  full_name: text(200), phone: text(30).regex(/^\+?[0-9 ()-]+$/).refine(value => value.replace(/\D/g, "").length >= 7),
  company_name: text(250), position: text(150), company_location: text(250),
  email: z.string().trim().email().max(254).toLowerCase(),
  callback_from: text(35), callback_until: text(35), callback_timezone: text(80),
}).strict()
export const acceptSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), password: z.string().min(12).max(128) }).strict()
export const staffSchema = z.object({
  user_id: text(100), role: z.enum(["administrator", "manager"]), create_only: z.boolean().optional(),
}).strict()
export const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  email: z.string().email().transform(value => value.toLowerCase()).optional(),
}).strict()

export async function staffFor(req: MedusaRequest) {
  const context = actor(req)
  if (!context?.actor_id || context.actor_type !== "user") throw forbidden()
  const [staff] = await admission(req.scope).listStaffMembers({ user_id: context.actor_id })
  if (!staff) throw forbidden()
  return staff
}
export async function administrator(req: MedusaRequest) {
  const staff = await staffFor(req)
  if (staff.role !== "administrator") throw forbidden()
  return staff
}
export async function scopedCompany(req: MedusaRequest, id: string) {
  const staff = await staffFor(req)
  const company = await admission(req.scope).retrieveCompany(id)
  if (staff.role !== "administrator" && company.manager_id !== staff.user_id) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company not found")
  }
  return company
}
export async function customerAccount(req: MedusaRequest) {
  const context = actor(req)
  if (context?.actor_type !== "customer" || !context.actor_id) throw forbidden()
  const service = admission(req.scope)
  const [member] = await service.listCompanyMembers({ customer_id: context.actor_id, disabled_at: null }, { take: 1 })
  if (!member) throw forbidden()
  const [company] = await service.listCompanies({ id: member.company_id, status: "approved" }, { take: 1 })
  if (!company) throw forbidden()
  return { company, email: member.email }
}

export async function customerCompany(req: MedusaRequest) {
  return (await customerAccount(req)).company
}

export function companyView(company: any) {
  return { ...company,
    callback_moscow_from: wallClock(new Date(company.callback_from), "Europe/Moscow"),
    callback_moscow_until: wallClock(new Date(company.callback_until), "Europe/Moscow"),
  }
}
export function locked<T>(scope: MedusaContainer, id: string, job: (signal?: AbortSignal) => Promise<T>) {
  return scope.resolve<ILockingModule>(Modules.LOCKING).execute(`portal:${id}`, job, { timeout: 10, expire: 30 })
}
export function checkLock(signal?: AbortSignal) { signal?.throwIfAborted() }

export async function submitApplication(req: MedusaRequest) {
  const input = parse(applicationSchema, req.body)
  let callback
  try { callback = validateCallback(input) } catch { throw invalid("Choose a future callback within Monday–Friday 08:00–17:00 Europe/Moscow; date, offset and client timezone must agree") }
  const key = createHash("sha256").update(input.email).digest("hex")
  await locked(req.scope, `email:${key}`, async signal => {
    const service = admission(req.scope)
    if ((await service.listCompanies({ email: input.email })).length) return
    checkLock(signal)
    await service.createCompanies({ ...input, ...callback })
  })
}
export async function companyAction(req: MedusaRequest, id: string, action: string) {
  return locked(req.scope, `company:${id}`, async signal => {
    const service = admission(req.scope)
    const company = await scopedCompany(req, id)
    const staff = await staffFor(req)
    const clearInvitations = () => service.updateCompanyMembers({
      selector: { company_id: id },
      data: { invitation_hash: null, invitation_expires_at: null },
    })
    if (action === "assign") {
      await administrator(req)
      const input = parse(z.object({ manager_id: text(100) }).strict(), req.body)
      const [manager] = await service.listStaffMembers({ user_id: input.manager_id, role: "manager" })
      if (!manager) throw invalid("Assign an existing portal manager")
      checkLock(signal)
      await clearInvitations()
      const updated = await service.updateCompanies({ id, manager_id: manager.user_id })
      return companyView(updated)
    }
    if (action === "decision") {
      const input = parse(z.object({ status: z.enum(["approved", "rejected"]) }).strict(), req.body)
      if (!company.manager_id) throw invalid("Assign a manager before reviewing the application")
      const [registered] = await service.listCompanyMembers({ company_id: id, customer_id: { $ne: null } }, { take: 1 })
      if (registered) throw invalid("An active company cannot be reviewed as a new application")
      checkLock(signal)
      await clearInvitations()
      return companyView(await service.updateCompanies({ id, status: input.status, decided_by: staff.user_id }))
    }
    if (action === "invite") {
      const input = parse(z.object({ email: z.string().trim().email().max(254).toLowerCase().optional(),
        replace: z.boolean().optional() }).strict(), req.body)
      if (company.status !== "approved" || !company.manager_id) throw invalid("Company must be approved and assigned")
      const email = input.email ?? company.email
      const [member] = await service.listCompanyMembers({ company_id: id, email }, { take: 1 })
      if (member?.customer_id || member?.disabled_at) throw invalid("This employee already has a membership")
      if (member?.invitation_hash && member.invitation_expires_at &&
        new Date(member.invitation_expires_at).getTime() > Date.now() && !input.replace) {
        throw new MedusaError(MedusaError.Types.CONFLICT, "Confirm replacement of the current invitation")
      }
      const auth = req.scope.resolve<IAuthModuleService>(Modules.AUTH)
      if ((await auth.listProviderIdentities({ provider: "emailpass", entity_id: email })).length) {
        throw invalid("Email is already registered")
      }
      const token = randomBytes(32).toString("hex")
      const expires_at = new Date(Date.now() + 72 * 3600000)
      checkLock(signal)
      const invitation = { invitation_hash: tokenHash(token), invitation_expires_at: expires_at }
      if (member) await service.updateCompanyMembers({ id: member.id, ...invitation })
      else await service.createCompanyMembers({ company_id: id, email, ...invitation })
      return { token, email, manager_id: company.manager_id, expires_at }
    }
    if (action === "disable-member") {
      const { member_id } = parse(z.object({ member_id: text(100) }).strict(), req.body)
      const [member] = await service.listCompanyMembers({ id: member_id, company_id: id }, { take: 1 })
      if (!member) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Employee not found")
      checkLock(signal)
      if (!member.disabled_at) {
        await service.updateCompanyMembers({ id: member.id, disabled_at: new Date(),
          invitation_hash: null, invitation_expires_at: null })
      }
      return { id: member.id, status: "disabled" }
    }
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Action not found")
  })
}
export async function acceptInvitation(req: MedusaRequest) {
  const input = parse(acceptSchema, req.body)
  const service = admission(req.scope)
  const hash = tokenHash(input.token)
  const [candidate] = await service.listCompanyMembers({ invitation_hash: hash }, { take: 1 })
  if (!candidate) throw invalid("Invitation is invalid or expired")
  return locked(req.scope, `company:${candidate.company_id}`, async signal => {
    const company = await service.retrieveCompany(candidate.company_id)
    const member = await service.retrieveCompanyMember(candidate.id)
    try { validateInvitation({ ...member, status: company.status, manager_id: company.manager_id }, hash) } catch { throw invalid("Invitation is invalid or expired") }
    return locked(req.scope, `email:${createHash("sha256").update(member.email).digest("hex")}`, async emailSignal => {
      checkLock(signal)
      checkLock(emailSignal)
      return activateMember(req, company, member, input.password, () => {
        checkLock(signal)
        checkLock(emailSignal)
      })
    })
  })
}

async function activateMember(
  req: MedusaRequest,
  company: Awaited<ReturnType<AdmissionService["retrieveCompany"]>>,
  member: Awaited<ReturnType<AdmissionService["retrieveCompanyMember"]>>,
  password: string,
  check: () => void,
) {
  const service = admission(req.scope)
  const auth = req.scope.resolve<IAuthModuleService>(Modules.AUTH)
  if ((await auth.listProviderIdentities({ provider: "emailpass", entity_id: member.email })).length) {
    throw invalid("Email is already registered; contact your manager")
  }
  check()
  const registered = await auth.register("emailpass", { body: { email: member.email, password } })
  if (!registered.success || !registered.authIdentity) throw invalid("Could not create account")
  const authId = registered.authIdentity.id
  let customerId: string | undefined
  try {
    check()
    const { result } = await createCustomerAccountWorkflow(req.scope).run({ input: {
      authIdentityId: authId,
      customerData: { email: member.email, company_name: company.company_name,
        ...(member.email === company.email ? { first_name: company.full_name, phone: company.phone } : {}) },
    } })
    customerId = result.id
    check()
    await service.updateCompanyMembers({ id: member.id, customer_id: customerId, invitation_hash: null, invitation_expires_at: null })
    return { customer_id: customerId, email: member.email }
  } catch (error) {
    if (customerId) await req.scope.resolve<ICustomerModuleService>(Modules.CUSTOMER).deleteCustomers(customerId)
    await auth.deleteAuthIdentities([authId])
    throw error
  }
}
export async function upsertStaff(req: MedusaRequest) {
  return locked(req.scope, "staff", async signal => {
    await administrator(req)
    const { user_id, role, create_only } = parse(staffSchema, req.body)
    await req.scope.resolve<IUserModuleService>(Modules.USER).retrieveUser(user_id)
    const service = admission(req.scope)
    const [existing] = await service.listStaffMembers({ user_id })
    if (existing && create_only) {
      if (existing.role === role) return existing
      throw new MedusaError(MedusaError.Types.CONFLICT, "This user already has a different portal role")
    }
    if (existing?.role === "administrator" && role !== "administrator" &&
      (await service.listStaffMembers({ role: "administrator" })).length <= 1) throw invalid("Cannot remove the last administrator")
    checkLock(signal)
    return existing ? service.updateStaffMembers({ id: existing.id, role }) : service.createStaffMembers({ user_id, role })
  })
}
