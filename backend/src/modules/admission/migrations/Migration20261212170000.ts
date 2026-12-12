import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261212170000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create view portal_chat_feed as
      SELECT message.company_id, message.id, CASE WHEN message.attachment_name IS NULL THEN 'text' ELSE 'attachment' END AS kind,
             message.order_id, message.actor_id, message.sender_type, message.text, message.created_at,
             NULL::text AS status, message.attachment_name, message.attachment_size
      FROM portal_chat_message message
      WHERE message.deleted_at IS NULL
      UNION ALL
      SELECT orders.company_id, orders.id || ':' || notice.event, CASE WHEN notice.event = 'documents_sent' THEN 'documents_sent' ELSE 'status' END,
             orders.id, notice.actor_id, 'system', NULL::text, notice.created_at,
             NULLIF(notice.event, 'documents_sent'), NULL::text, NULL::integer
      FROM portal_order_request orders
      CROSS JOIN LATERAL (VALUES
        ('submitted', orders.author_id, orders.created_at),
        ('proposal', orders.proposal->>'author_id', (orders.proposal->>'proposed_at')::timestamptz),
        (orders.proposal->>'status', orders.proposal->>'decided_by', (orders.proposal->>'decided_at')::timestamptz),
        ('confirmed', orders.confirmed_by, orders.confirmed_at),
        ('paid', orders.paid_by, orders.paid_at),
        ('shipped', orders.shipped_by, orders.shipped_at),
        ('documents_sent', orders.documents_sent_by, orders.documents_sent_at)
      ) AS notice(event, actor_id, created_at)
      WHERE orders.deleted_at IS NULL AND notice.created_at IS NOT NULL`)
    this.addSql(`create table portal_chat_read (
      actor_id text not null, message_id text not null, read_at timestamptz not null default now(),
      primary key(actor_id, message_id)
    )`)
  }
}
