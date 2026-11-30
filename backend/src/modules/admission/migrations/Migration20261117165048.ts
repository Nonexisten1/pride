import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261117165048 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "portal_staff_member" drop constraint if exists "portal_staff_member_user_id_unique";`);
    this.addSql(`alter table if exists "portal_company" drop constraint if exists "portal_company_invitation_hash_unique";`);
    this.addSql(`alter table if exists "portal_company" drop constraint if exists "portal_company_customer_id_unique";`);
    this.addSql(`alter table if exists "portal_company" drop constraint if exists "portal_company_email_unique";`);
    this.addSql(`create table if not exists "portal_company" ("id" text not null, "email" text not null, "full_name" text not null, "phone" text not null, "company_name" text not null, "position" text not null, "company_location" text not null, "callback_from" timestamptz not null, "callback_until" timestamptz not null, "callback_timezone" text not null, "status" text check ("status" in ('pending', 'approved', 'rejected')) not null default 'pending', "manager_id" text null, "customer_id" text null, "decided_by" text null, "invitation_hash" text null, "invitation_expires_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "portal_company_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_portal_company_email_unique" ON "portal_company" ("email") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_portal_company_customer_id_unique" ON "portal_company" ("customer_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_portal_company_invitation_hash_unique" ON "portal_company" ("invitation_hash") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_portal_company_deleted_at" ON "portal_company" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "portal_staff_member" ("id" text not null, "user_id" text not null, "role" text check ("role" in ('administrator', 'manager')) not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "portal_staff_member_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_portal_staff_member_user_id_unique" ON "portal_staff_member" ("user_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_portal_staff_member_deleted_at" ON "portal_staff_member" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "portal_company" cascade;`);

    this.addSql(`drop table if exists "portal_staff_member" cascade;`);
  }

}
