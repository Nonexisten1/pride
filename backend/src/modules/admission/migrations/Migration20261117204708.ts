import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261117204708 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "portal_order_request" drop constraint if exists "portal_order_request_company_id_request_id_unique";`);
    this.addSql(`create table if not exists "portal_order_request" ("id" text not null, "company_id" text not null, "request_id" text not null, "items" jsonb not null, "total_kopecks" numeric not null, "status" text check ("status" in ('submitted', 'confirmed')) not null default 'submitted', "confirmed_by" text null, "confirmed_at" timestamptz null, "raw_total_kopecks" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "portal_order_request_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_portal_order_request_deleted_at" ON "portal_order_request" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_portal_order_request_company_id_request_id_unique" ON "portal_order_request" ("company_id", "request_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "portal_order_request" cascade;`);
  }

}
