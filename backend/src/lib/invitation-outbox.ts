import { documentMail } from "./documents"
import { createHmac, randomBytes, randomUUID } from "node:crypto"
import type { Context } from "@medusajs/framework/types"
import type AdmissionService from "../modules/admission/service"
import { tokenHash } from "../modules/admission/policy.cjs"
import { chatMail } from "./chat-mail"
import { blockedReason, sendDocumentMail, sendChatMail, sendInvitationMail, sendEventMail, type EventTask } from "./invitation-mail"
import type { portalDb } from "./portal-db"

type Database = ReturnType<typeof portalDb>
type Task = { owner_id?: string; event?: EventTask["event"] | "digest" | "copy" | "document"; id: string; role: "customer" | "manager"; email: string; invitation_id: string; attempts: number; started_at: Date }
const retryMinutes = [1, 5, 15, 60, 180, 360, 720, 1440]

function mailEnabled(env: NodeJS.ProcessEnv) {
  return ["capture", "allowlist", "redirect"].includes(env.EMAIL_DELIVERY_MODE ?? "")
}

// The database holds only the random delivery ID and the existing invitation hash.
function deriveToken({ id, role, email }: Pick<Task, "id" | "role" | "email">, env: NodeJS.ProcessEnv) {
  const key = env.INVITATION_MAIL_KEY
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw Error("Invalid invitation mail key")
  return createHmac("sha256", Buffer.from(key, "hex")).update(`${id}:${role}:${email}`).digest("hex")
}

export async function issueInvitation(service: AdmissionService, role: Task["role"], email: string,
  save: (hash: string, context?: Context) => Promise<{ id: string }>, env = process.env) {
  if (!mailEnabled(env)) {
    const token = randomBytes(32).toString("hex")
    const issued = await save(tokenHash(token))
    return { token, id: issued.id }
  }
  const id = randomUUID()
  const token = deriveToken({ id, role, email }, env)
  return service.withInvitationOutbox(async context => {
    const issued = await save(tokenHash(token), context)
    await context.transactionManager!.execute(`insert into portal_invitation_outbox
      (id, role, email, invitation_id) values (?, ?, ?, ?)`, [id, role, email, issued.id])
    return { token, id: issued.id }
  })
}

async function activeExpiry(db: Database, task: Task, token: string) {
  const hash = tokenHash(token)
  if (task.role === "manager") {
    const row = await db("portal_staff_invitation").where({ id: task.invitation_id, email: task.email,
      token_hash: hash, deleted_at: null }).first("expires_at")
    return row?.expires_at
  }
  const row = await db("portal_company_member as m").join("portal_company as c", "c.id", "m.company_id")
    .where({ "m.id": task.invitation_id, "m.email": task.email, "m.invitation_hash": hash, "m.customer_id": null,
      "m.deleted_at": null, "m.disabled_at": null, "c.deleted_at": null, "c.status": "approved" })
    .first("m.invitation_expires_at")
  return row?.invitation_expires_at
}

export function failureReason(error: unknown) {
  const { responseCode, code } = (error ?? {}) as { responseCode?: number; code?: string }
  if (code === "EPARTIALMAIL") return "partial"
  if (code === "EMAILSIZE") return "size"
  if (responseCode && responseCode >= 500) return "smtp_rejected"
  if (responseCode && responseCode >= 400) return "smtp_temporary"
  if (code === "EDNS") return "dns"
  if (code === "EPRIVATEFILE") return "attachment"
  return "uncertain"
}

function inactiveReason(event: Task["event"]) {
  if (!event) return "invitation_inactive"
  if (event === "document") return "document_inactive"
  if (event === "digest" || event === "copy") return "chat_inactive"
  return "recipient_inactive"
}

function errorStatus(reason: string, attempt: number) {
  if (reason === "size" || reason === "smtp_rejected") return "failed"
  if (reason === "uncertain" || reason === "partial") return "unknown"
  return attempt <= retryMinutes.length ? "retrying" : "failed"
}

export async function deliverNextInvitation(db: Database, env: NodeJS.ProcessEnv, send = sendInvitationMail) {
  if (!mailEnabled(env) || env.EMAIL_RECOVERY_PAUSED === "true") return false
  const claim = await db.transaction(async trx => {
    const approved = await trx("portal_mail_control").where({ paused: false })
      .whereRaw("approved_table = tableoid").forShare().first()
    if (!approved) return
    const row: Task | undefined = await trx("portal_invitation_outbox").whereIn("status", ["pending", "retrying"])
      .where("next_at", "<=", trx.fn.now()).orderBy("next_at").forUpdate().skipLocked().first()
    if (!row) return
    const task = trx("portal_invitation_outbox").where({ id: row.id })
    let message
    if (row.event === "document") {
      const document = await documentMail(trx, row)
      if (document) message = { email: row.email, document }
    } else if (row.event === "digest" || row.event === "copy") {
      const entries = await chatMail(trx, row)
      if (entries.length) message = { event: row.event, email: row.email, entries }
    } else if (row.event) {
      const eligible = !row.owner_id || (await trx.raw(
        "select 1 from portal_recipients(?, ?) where owner_id=? and email=?",
        [row.invitation_id, row.event, row.owner_id, row.email],
      )).rowCount > 0
      if (eligible) message = { event: row.event, email: row.email, invitation_id: row.invitation_id, owner_id: row.owner_id }
    } else {
      const token = deriveToken(row, env)
      const expiry = await activeExpiry(trx, row, token)
      if (expiry && new Date(expiry).getTime() > Date.now()) {
        message = { role: row.role, email: row.email, token, expiresAt: new Date(expiry) }
      }
    }
    const attempt = row.attempts + 1
    if (!message) {
      const reason = inactiveReason(row.event)
      await task.update({ status: "cancelled", attempts: attempt })
      await trx("portal_invitation_attempt").insert({ delivery_id: row.id, attempt, status: "cancelled", reason })
      return null
    }
    const started = row.started_at ?? new Date()
    await task.update({ status: "processing", attempts: attempt, started_at: started })
    await trx("portal_invitation_attempt").insert({ delivery_id: row.id, attempt, status: "processing" })
    return { row, message, attempt, started }
  })
  if (!claim) return claim === null
  const { row, message, attempt, started } = claim
  let status: string
  let reason: string | undefined
  try {
    const result = "document" in message ? await sendDocumentMail(message, env) :
      "entries" in message ? await sendChatMail(message, env) : "event" in message ? await sendEventMail(message, env) : await send(message, env)
    status = result === "sent" ? "sent" : "cancelled"
    if (result === "blocked") reason = blockedReason(row.email, env)
    if (result === "expired") reason = "invitation_inactive"
  } catch (error) {
    reason = failureReason(error)
    status = errorStatus(reason, attempt)
  }
  const next = status === "retrying" ? new Date(started.getTime() + retryMinutes[attempt - 1] * 60000) : undefined
  await db.transaction(async trx => {
    await trx("portal_invitation_outbox").where({ id: row.id }).update({ status, next_at: next })
    await trx("portal_invitation_attempt").where({ delivery_id: row.id, attempt }).update({ status, reason })
  })
  return true
}

// A crash after SMTP accepted DATA cannot be distinguished from an unsent message.
export async function recoverInterruptedInvitations(db: Database) {
  await db.raw(`with interrupted as (
    update portal_invitation_attempt set status = 'unknown'
    where status = 'processing' and started_at < now() - interval '5 minutes'
    returning delivery_id, attempt
  ) update portal_invitation_outbox d set status = 'unknown' from interrupted i
    where d.id = i.delivery_id and d.attempts = i.attempt and d.status = 'processing'`)
}
