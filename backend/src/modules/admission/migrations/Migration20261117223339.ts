import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261117223339 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "portal_chat_message" drop constraint if exists "portal_chat_message_company_id_sender_type_actor_id_request_id_unique";`);
    this.addSql(`create table if not exists "portal_chat_message" ("id" text not null, "company_id" text not null, "order_id" text null, "request_id" text not null, "actor_id" text not null, "sender_type" text check ("sender_type" in ('customer', 'manager')) not null, "text" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "portal_chat_message_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_portal_chat_message_deleted_at" ON "portal_chat_message" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_portal_chat_message_company_id_sender_type_actor_id_request_id_unique" ON "portal_chat_message" ("company_id", "sender_type", "actor_id", "request_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_portal_chat_message_company_id_created_at_id" ON "portal_chat_message" ("company_id", "created_at", "id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "portal_chat_message" cascade;`);
  }

}
