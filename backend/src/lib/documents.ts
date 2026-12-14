import { randomUUID } from "node:crypto"
import { canDownload, planChange } from "./document-policy"
import type { portalDb } from "./portal-db"
import type { StoredAttachment } from "./private-files"

type Database = ReturnType<typeof portalDb>
type Actor = { company_id: string; actor_id: string }
type Metadata = { category: string; number?: string | null; document_date?: string | null; comment?: string | null }
type Source = { message_id: string; attachment_index: number }
type NewDocument = { metadata: Metadata; order_id?: string; selected: string[]; manual?: boolean; file: StoredAttachment; source?: Source }
type Change = { action: "edit"; metadata: Metadata } | { action: "replace"; file: StoredAttachment; selected?: string[] } |
  { action: "cancel" } | { action: "resend"; selected: string[] }

async function activeBuyers(db: Database, company_id: string) {
  const rows = await db("portal_chat_audience").where({ company_id }).select("owner_id", "email")
  return new Map<string,string>(rows.map(row => [row.owner_id, row.email]))
}

type Delivery = { document_id: string; version: number; actor_id: string; owner_id: string }
async function recordDelivery(db: Database, identity: Delivery, email: string, method: "manual" | "automatic" | "cancel", source?: Source) {
  const id = randomUUID()
  if (source && method === "automatic") {
    const sent = await db("portal_chat_delivery as c").join("portal_invitation_outbox as o", "o.id", "c.delivery_id")
      .where({ "c.message_id": source.message_id, "c.owner_id": identity.owner_id, "o.email": email,
        "o.status": "sent", "o.event": "copy" }).whereNotNull("c.copy_request").first("o.id")
    if (sent) {
      await db("portal_document_delivery").insert({ id, ...identity, method: "chat", delivery_id: sent.id })
      return
    }
  }
  const delivery_id = method === "manual" ? null : randomUUID()
  if (delivery_id) {
    await db("portal_invitation_outbox").insert({ id: delivery_id, role: "customer", email,
      owner_id: identity.owner_id, invitation_id: identity.document_id, event: "document" })
  }
  await db("portal_document_delivery").insert({ id, ...identity, method, delivery_id })
}

export async function createDocument(db: Database, actor: Actor, input: NewDocument) {
  const buyers = await activeBuyers(db, actor.company_id)
  const recipients = new Set(input.selected)
  if (!recipients.size || [...recipients].some(id => !buyers.has(id))) throw new Error("Invalid recipients")
  const id = randomUUID()
  const identity = { document_id: id, version: 1, actor_id: actor.actor_id }
  await db("portal_document").insert({ ...input.metadata, id, order_id: input.order_id, company_id: actor.company_id, created_by: actor.actor_id })
  await db("portal_document_version").insert({ ...identity, file: input.file, ...input.source })
  await db("portal_document_change").insert({ ...identity, id: randomUUID(), action: "create", details: input.metadata })
  for (const owner_id of recipients) {
    await recordDelivery(db, { ...identity, owner_id }, buyers.get(owner_id)!, input.manual ? "manual" : "automatic", input.source)
  }
  return id
}

export async function changeDocument(db: Database, actor: Actor, id: string, input: Change) {
  const key = { id, company_id: actor.company_id }
  const doc = await db("portal_document").where(key).forUpdate().first()
  if (!doc) throw new Error("Document not found")
  const buyers = await activeBuyers(db, actor.company_id)
  const previous = await db("portal_document_delivery").where({ document_id: id, version: doc.version }).pluck("owner_id")
  const { version, cancelled, recipients } = planChange(doc, input.action, {
    active: [...buyers.keys()], previous, selected: "selected" in input ? input.selected ?? [] : [],
  })
  const identity = { document_id: id, version, actor_id: actor.actor_id }
  const details = input.action === "edit" ? input.metadata : {}
  if (input.action === "replace") await db("portal_document_version").insert({ ...identity, file: input.file })
  if (input.action !== "resend") {
    await db("portal_document").where(key).update({ ...details, version, cancelled })
    await db("portal_document_change").insert({ ...identity, id: randomUUID(), action: input.action, details })
  }
  for (const owner_id of recipients) {
    await recordDelivery(db, { ...identity, owner_id }, buyers.get(owner_id)!, cancelled ? "cancel" : "automatic")
  }
}

export type DocumentMail = { category: string; version: number; cancelled: boolean; file: StoredAttachment }

export async function documentMail(db: Database, task: { id: string; email: string }): Promise<DocumentMail | undefined> {
  const { rows } = await db.raw(`select d.category,d.version,d.cancelled,v.file
    from portal_document_delivery r join portal_document d on d.id=r.document_id and d.version=r.version
    join portal_document_version v on v.document_id=d.id and v.version=d.version
    join portal_chat_audience a on a.company_id=d.company_id and a.owner_id=r.owner_id
    where r.delivery_id=? and a.email=? and r.method=case when d.cancelled then 'cancel' else 'automatic' end`,
  [task.id,task.email])
  return rows[0]
}

type Filters = { order_id?: string; category?: string; date?: string; offset?: number }

export async function listDocuments(db: Database, company_id: string, staff: boolean, filters: Filters) {
  const query = db("portal_document").where({ company_id })
  if (filters.order_id) query.where({ order_id: filters.order_id })
  if (filters.category) query.where({ category: filters.category })
  if (filters.date) query.where({ document_date: filters.date })
  const rows = await query.orderBy("created_at", "desc").orderBy("id").limit(51).offset(filters.offset ?? 0)
    .select("id", "order_id", "category", "number", "document_date", "comment", "version", "cancelled", "created_at")
  const page = rows.slice(0, 50)
  const ids = page.map(doc => doc.id)
  const versions = await db("portal_document_version").whereIn("document_id", ids).orderBy("version", "desc")
    .select("document_id", "version", "created_at", db.raw("file->>'filename' as filename"), ...(staff ? ["actor_id"] : []))
  const changes = staff ? await db("portal_document_change").whereIn("document_id", ids).orderBy("created_at", "desc") : []
  const deliveries = staff ? await db("portal_document_delivery as r").leftJoin("portal_invitation_outbox as o", "o.id", "r.delivery_id")
    .whereIn("r.document_id", ids).orderBy("r.created_at", "desc")
    .select("r.document_id", "r.owner_id", "r.actor_id", "r.version", "r.method", "r.created_at", "o.status") : []
  const recipients = staff ? await db("portal_chat_audience").where({company_id}).select("owner_id", "email") : undefined
  return { recipients, has_more: rows.length > 50, documents: page.map(doc => ({ ...doc,
    versions: versions.filter(row => row.document_id === doc.id),
    ...(staff && { changes: changes.filter(row => row.document_id === doc.id), deliveries: deliveries.filter(row => row.document_id === doc.id) }),
  })) }
}

export async function documentFile(db: Database, company_id: string, staff: boolean, id: string, version: number) {
  const row = await db("portal_document as d").join("portal_document_version as v", "d.id", "v.document_id")
    .where({ "d.id": id, "d.company_id": company_id, "v.version": version }).first("d.version", "d.cancelled", "v.file")
  return row && canDownload(row, version, staff) ? row.file as StoredAttachment : undefined
}
