import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261118120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table "portal_company_member" (
      "id" text primary key, "company_id" text not null references "portal_company" ("id"),
      "email" text not null, "customer_id" text null, "disabled_at" timestamptz null,
      "invitation_hash" text null, "invitation_expires_at" timestamptz null,
      "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(),
      "deleted_at" timestamptz null
    );`)
    this.addSql(`create unique index "IDX_portal_company_member_company_id_email_unique" on "portal_company_member" ("company_id", "email") where deleted_at is null;`)
    this.addSql(`create unique index "IDX_portal_company_member_customer_id_unique" on "portal_company_member" ("customer_id") where deleted_at is null;`)
    this.addSql(`create unique index "IDX_portal_company_member_invitation_hash_unique" on "portal_company_member" ("invitation_hash") where deleted_at is null;`)
    this.addSql(`create index "IDX_portal_company_member_deleted_at" on "portal_company_member" ("deleted_at") where deleted_at is null;`)
    this.addSql(`insert into "portal_company_member" ("id", "company_id", "email", "customer_id", "invitation_hash", "invitation_expires_at")
      select 'pcmb_' || "id", "id", "email", "customer_id", "invitation_hash", "invitation_expires_at"
      from "portal_company" where deleted_at is null and ("customer_id" is not null or "invitation_hash" is not null);`)
    this.addSql(`alter table "portal_company" drop column "customer_id", drop column "invitation_hash", drop column "invitation_expires_at";`)
  }

  override async down(): Promise<void> {
    throw new Error("Rolling back would discard company memberships. Restore a pre-migration backup instead.")
  }
}
