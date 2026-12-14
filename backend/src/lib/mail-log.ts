import type { portalDb } from "./portal-db"

type Database = ReturnType<typeof portalDb>
type Filters = { event?: string; status?: string; email?: string }

export async function mailLog(db: Database, filters: Filters) {
  const query = db("portal_mail_log as l").select("l.id", "l.event", "l.status", "l.email", "l.created_at", "l.changed_at",
    db.raw(`coalesce((select json_agg(json_build_object('attempt',a.attempt,'status',a.status,'reason',a.reason,'started_at',a.started_at)
      order by a.attempt) from portal_invitation_attempt a where a.delivery_id=l.id),'[]') attempts`))
  if (filters.status) query.where("l.status", filters.status)
  if (filters.event) query.where("l.event", filters.event)
  if (filters.email) query.whereRaw("lower(l.email)=lower(?)", [filters.email.trim()])
  const rows = await query.orderBy("l.created_at", "desc").orderBy("l.id").limit(100)
  return rows.map(row => ({ ...row, can_retry: row.status === "failed" && repeatable.includes(row.event) }))
}

export async function cleanMailLog(db: Database, now = new Date(), env = process.env) {
  function cutoff(key: string, fallback: number) {
    const days = Number(env[key] ?? fallback)
    if (!Number.isSafeInteger(days) || days < 1 || days > 36500) throw new Error(`Invalid ${key}`)
    return new Date(now.getTime() - days * 86400000)
  }
  await db.transaction(async trx => {
    await trx("portal_invitation_outbox").whereIn("id", trx("portal_mail_log").select("id")
      .whereIn("status", ["sent", "cancelled"]).where("changed_at", "<=", cutoff("MAIL_OUTBOX_DAYS", 7)))
      .whereIn("status", ["sent", "cancelled"]).delete()
    await trx("portal_invitation_attempt").where("started_at", "<=", cutoff("MAIL_ATTEMPT_DAYS", 30)).delete()
    await trx("portal_mail_log as l").whereIn("l.status", ["sent", "cancelled"])
      .where("l.changed_at", "<=", cutoff("MAIL_HISTORY_DAYS", 90))
      .whereNotExists(trx("portal_invitation_outbox as o").whereRaw("o.id=l.id"))
      .whereNotExists(trx("portal_document_delivery as d").whereRaw("d.delivery_id=l.id")).delete()
  })
}

const repeatable = ["submitted", "proposal", "accepted", "rejected", "confirmed", "paid", "shipped"]

export async function retryMail(db: Database, id: string) {
  if (process.env.EMAIL_RECOVERY_PAUSED === "true") return false
  return db.transaction(async trx => {
    const approved = await trx("portal_mail_control").where({ paused: false })
      .whereRaw("approved_table = tableoid").forShare().first()
    if (!approved) return false
    const count = await trx("portal_invitation_outbox").where({ id, status: "failed" })
      .whereIn("event", repeatable).update({ status: "pending", next_at: trx.fn.now() })
    return count === 1
  })
}
