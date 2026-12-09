import { createHash } from "node:crypto"
import type { MedusaRequest } from "@medusajs/framework/http"
import type { IAuthModuleService } from "@medusajs/framework/types"
import { generateEntityId, MedusaError, Modules } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { checkLock, companyAction, companyView, invalid, locked, pageSchema, parse, staffFor } from "./admission"
import { portalDb } from "./portal-db"
import { validInn, companySuggestion } from "./inn.cjs"
import { validateCallback } from "../modules/admission/policy.cjs"

const applications = "portal_application"
const companies = "portal_company"
const text = (max: number) => z.string().trim().min(1).max(max)
const innSchema = z.string().trim().refine(validInn)
const contact = {
  full_name: text(200), phone: text(30).regex(/^\+?[0-9 ()-]+$/).refine(value => value.replace(/\D/g, "").length >= 7),
  position: text(150), company_location: text(250), inn: innSchema,
}
const applicationSchema = z.object({ ...contact, company_name: text(250), email: z.string().trim().email().max(254).toLowerCase(),
  callback_from: text(35), callback_until: text(35), callback_timezone: text(80),
}).strict()
const decisionSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("rejected") }).strict(),
  z.object({ status: z.literal("approved"), ...contact, checked_details: z.literal(true), checked_company: z.literal(true),
    company: z.discriminatedUnion("mode", [
      z.object({ mode: z.literal("existing"), id: z.string().regex(/^pco_[a-z0-9]+$/i) }).strict(),
      z.object({ mode: z.literal("new"), name: text(250), location: text(250) }).strict(),
    ]),
  }).strict(),
])
const missing = () => new MedusaError(MedusaError.Types.NOT_FOUND, "Application not found")
const conflict = (message: string) => new MedusaError(MedusaError.Types.CONFLICT, message)

async function allowRequest(req: MedusaRequest, operation: string, limit: number, globalLimit: number) {
  const db = portalDb(req.scope)
  await db("portal_admission_rate").where("expires_at", "<", db.fn.now()).delete()
  for (const [subject, cap] of [[req.ip ?? "unknown", limit], ["all", globalLimit]] as const) {
    const key = createHash("sha256").update(`${operation}:${subject}`).digest("hex")
    const result = await db.raw(`insert into portal_admission_rate (id, hits, expires_at)
      values (?, 1, now() + interval '15 minutes')
      on conflict (id) do update set hits = portal_admission_rate.hits + 1
      where portal_admission_rate.hits < ? returning id`, [key, cap])
    if (!result.rows.length) return false
  }
  return true
}

export async function suggestCompany(req: MedusaRequest) {
  const { inn } = parse(z.object({ inn: innSchema }).strict(), req.body)
  const key = process.env.DADATA_API_KEY
  if (!key || !await allowRequest(req, "suggestion", 60, 100)) return { name: null }
  return { name: await companySuggestion(inn, key) }
}

export async function submitApplication(req: MedusaRequest) {
  const input = parse(applicationSchema, req.body)
  let callback
  try { callback = validateCallback(input) } catch { throw invalid("Choose a future callback within Moscow business hours") }
  if (!await allowRequest(req, "application", 30, 120)) return "limited"
  const key = createHash("sha256").update(input.email).digest("hex")
  return locked(req.scope, `email:${key}`, async signal => {
    const auth = req.scope.resolve<IAuthModuleService>(Modules.AUTH)
    if ((await auth.listProviderIdentities({ provider: "emailpass", entity_id: input.email }, { take: 1 })).length) return "registered"
    checkLock(signal)
    await portalDb(req.scope)(applications).insert({ id: generateEntityId(undefined, "pca"), ...input, ...callback }).onConflict().ignore()
    return "accepted"
  })
}

export async function listApplications(req: MedusaRequest) {
  await staffFor(req)
  const { limit, offset, email } = parse(pageSchema, req.query)
  const query = portalDb(req.scope)(applications).where(email ? { email } : {})
  const [rows, count] = await Promise.all([
    query.clone().select("id", "company_name", "email", "status", "inn").orderBy("created_at", "desc").orderBy("id").limit(limit).offset(offset),
    query.clone().count({ count: "*" }).first(),
  ])
  return { applications: rows, count: Number(count?.count ?? 0), limit, offset }
}

export async function getApplication(req: MedusaRequest, id: string) {
  await staffFor(req)
  const db = portalDb(req.scope)
  const row = await db(applications).where({ id }).first()
  if (!row) throw missing()
  const company = row.company_id && await db(companies).where({ id: row.company_id, deleted_at: null }).first()
  return { application: companyView(row), company: company ? { id: company.id, company_name: company.company_name } : null }
}

export async function findCompany(req: MedusaRequest) {
  await staffFor(req)
  const { inn } = parse(z.object({ inn: innSchema }).strict(), req.query)
  const company = await portalDb(req.scope)(companies).select("id", "inn", "company_name", "company_location")
    .where({ inn, status: "approved", deleted_at: null }).first()
  return { company: company ?? null }
}

export async function decideApplication(req: MedusaRequest, id: string) {
  const staff = await staffFor(req)
  const decision = parse(decisionSchema, req.body)
  return portalDb(req.scope).transaction(async tx => {
    const row = await tx(applications).where({ id }).forUpdate().first()
    if (!row) throw missing()
    if (row.status !== "pending") throw conflict("Application already reviewed")
    const audit = { status: decision.status, decided_by: staff.user_id, decided_at: tx.fn.now() }
    if (decision.status === "rejected") {
      await tx(applications).where({ id }).update(audit)
      return { status: decision.status }
    }
    const { company, status, ...reviewed } = decision
    let companyId: string
    if (company.mode === "existing") {
      const match = await tx(companies).where({ id: company.id, inn: reviewed.inn, status, deleted_at: null }).forShare().first()
      if (!match) throw conflict("Company does not match the reviewed INN")
      companyId = match.id
    } else {
      companyId = generateEntityId(undefined, "pco")
      const inserted = await tx(companies).insert({ id: companyId, inn: reviewed.inn, email: row.email,
        full_name: reviewed.full_name, phone: reviewed.phone, position: reviewed.position,
        company_name: company.name, company_location: company.location,
        callback_from: row.callback_from, callback_until: row.callback_until, callback_timezone: row.callback_timezone,
        status, decided_by: staff.user_id,
      }).onConflict(tx.raw("(inn) where deleted_at is null")).ignore().returning("id")
      if (!inserted.length) throw conflict("A company with this INN already exists; search again")
    }
    await tx(applications).where({ id }).update({ ...audit, company_id: companyId, reviewed: JSON.stringify(reviewed) })
    return { status, company_id: companyId }
  })
}

export async function inviteApplicant(req: MedusaRequest, id: string) {
  await staffFor(req)
  const row = await portalDb(req.scope)(applications).where({ id }).first()
  if (!row) throw missing()
  if (row.status !== "approved") throw invalid("Application must be approved")
  return companyAction(req, row.company_id, "invite", row.email)
}
