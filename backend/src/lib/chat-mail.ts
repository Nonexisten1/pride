import type { AttachmentSet } from "./private-files"
import { randomUUID } from "node:crypto"
import { forbidden } from "./admission"
import type { portalDb } from "./portal-db"

type Database = ReturnType<typeof portalDb>
type Viewer = { company_id: string; actor_id: string; sender_type: string }

export async function queueDigests(db: Database) {
  await db.transaction(async trx => {
    const lock = await trx.raw("select pg_try_advisory_xact_lock(hashtext('portal_chat_digest')) acquired")
    if (!lock.rows[0].acquired) return
    await trx.raw(`with due as (
      select d.owner_id,d.thread_id,t.role,t.email from portal_chat_delivery d
      join portal_chat_message m on m.id=d.message_id
      join portal_chat_targets t on t.owner_id=d.owner_id and t.message_id=d.message_id
      where d.delivery_id is null
      group by d.owner_id,d.thread_id,t.role,t.email
      having min(m.created_at)<=now()-interval '2 minutes' and not exists (
        select from portal_chat_delivery prev join portal_invitation_outbox o on o.id=prev.delivery_id
        where prev.owner_id=d.owner_id and prev.thread_id=d.thread_id and prev.copy_request is null
          and o.created_at>now()-interval '30 minutes' and o.status not in ('cancelled','failed')
          and not exists (select from portal_chat_read r where r.actor_id=prev.actor_id and r.message_id=prev.message_id))
      limit 100
    ), queued as (
      insert into portal_invitation_outbox(id,event,owner_id,invitation_id,role,email)
        select gen_random_uuid(),'digest',owner_id,thread_id,role,email from due returning id,owner_id,invitation_id
    ) update portal_chat_delivery d set delivery_id=q.id from queued q
      where d.delivery_id is null and q.owner_id=d.owner_id and q.invitation_id=d.thread_id`)
  })
}

export async function copyMessage(db: Database, viewer: Viewer, id: string, recipients: string[], request: string) {
  if (viewer.sender_type !== "manager") throw forbidden()
  await db.transaction(async trx => {
    const message = await trx("portal_chat_message").where({ id, company_id: viewer.company_id,
      actor_id: viewer.actor_id, sender_type: "manager", deleted_at: null }).forUpdate().first()
    if (!message || await trx("portal_obsolete_attachment").where({ message_id: id }).first()) throw forbidden()
    const buyers = await trx("portal_chat_audience").where({ company_id: viewer.company_id }).whereIn("owner_id", recipients)
    if (!buyers.length || buyers.length !== recipients.length) throw forbidden()
    for (const { owner_id, actor_id, email } of buyers) {
      const identity = { message_id: id, owner_id, copy_request: request }
      if (await trx("portal_chat_delivery").where(identity).first()) continue
      const delivery_id = randomUUID()
      await trx("portal_invitation_outbox").insert({ id: delivery_id, email, owner_id, role: "customer", event: "copy", invitation_id: id })
      await trx("portal_chat_delivery").insert({ ...identity, actor_id, delivery_id, copied_by: viewer.actor_id,
        thread_id: message.order_id ?? message.company_id })
      await trx("portal_chat_delivery").where({ message_id:id, owner_id, delivery_id:null }).delete()
    }
  })
}

export async function chatMail(db: Database, task: { id: string; email: string }) {
  const { rows } = await db.raw(`select m.text, m.attachment_name, m.attachment_data, m.private_files
    from portal_chat_delivery d join portal_chat_message m on m.id=d.message_id and m.deleted_at is null
    join portal_chat_audience a on a.owner_id=d.owner_id and a.actor_id=d.actor_id and a.email=?
    where d.delivery_id=? and (a.company_id=m.company_id or a.role='manager')
    and (d.copy_request is null or not exists (select from portal_obsolete_attachment v where v.message_id=m.id))
    and (d.copy_request is not null or (
      exists (select from portal_chat_targets t where t.message_id=m.id and t.owner_id=d.owner_id)
      and not exists (select from portal_chat_read r where r.message_id=m.id and r.actor_id=d.actor_id)
      and not exists (select from portal_chat_delivery c where c.owner_id=d.owner_id and c.message_id=m.id and c.copy_request is not null)))
    order by m.created_at,m.id`, [task.email,task.id])
  return rows as { text: string; attachment_name: string | null; attachment_data: string | null; private_files?: AttachmentSet | null }[]
}
