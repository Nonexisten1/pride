import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { parse } from "./admission"
import { portalDb } from "./portal-db"
import { chatParticipant } from "./company-chat"

type Database = ReturnType<typeof portalDb>
type Viewer = { company_id: string; actor_id: string; sender_type?: string }
const receipts = z.object({ ids: z.array(z.string().min(1).max(150)).min(1).max(100) }).strict()

export async function markRead(db: Database, viewer: Viewer, ids: string[]) {
  await db.raw(`insert into portal_chat_read(actor_id, message_id)
    select ?, id from portal_chat_feed where company_id=? and actor_id is distinct from ?
      and id=any(?::text[]) order by id on conflict do nothing`,
  [viewer.actor_id, viewer.company_id, viewer.actor_id, ids])
}

export async function chatState(db: Database, viewer: Viewer) {
  const { rows } = await db.raw(`select count(*) filter(where f.actor_id is distinct from ? and r.message_id is null)::int unread,
      count(*)::int total, max(f.created_at) latest, max(r.read_at) last_read
    from portal_chat_feed f left join portal_chat_read r on r.actor_id=? and r.message_id=f.id
    where f.company_id=?`, [viewer.actor_id, viewer.actor_id, viewer.company_id])
  if (viewer.sender_type === "manager") {
    const result = await db.raw(`select md5(string_agg(o.id::text || ':' || o.status, ',' order by o.id)) revision
      from portal_chat_message m join portal_chat_delivery d on d.message_id=m.id
      join portal_invitation_outbox o on o.id=d.delivery_id
      where m.company_id=? and m.deleted_at is null and d.copy_request is not null`, [viewer.company_id])
    rows[0].copies = result.rows[0].revision
  }
  return rows[0]
}

export function readRoute(staff: boolean, update: boolean) {
  return async (req: MedusaRequest, res: MedusaResponse) => {
    const viewer = await chatParticipant(req, staff)
    const db = portalDb(req.scope)
    if (update) await markRead(db, viewer, parse(receipts, req.body).ids)
    res.setHeader("Cache-Control", "no-store")
    res.json(await chatState(db, viewer))
  }
}
