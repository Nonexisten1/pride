import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261202120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table "portal_staff_invitation" (
      "id" text primary key, "email" text not null, "token_hash" text null, "expires_at" timestamptz not null,
      "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(),
      "deleted_at" timestamptz null
    );`)
    this.addSql(`create unique index "IDX_portal_staff_invitation_email_unique" on "portal_staff_invitation" ("email") where deleted_at is null;`)
    this.addSql(`create unique index "IDX_portal_staff_invitation_token_hash_unique" on "portal_staff_invitation" ("token_hash") where deleted_at is null;`)
    this.addSql(`create index "IDX_portal_staff_invitation_deleted_at" on "portal_staff_invitation" ("deleted_at") where deleted_at is null;`)
  }

  override async down(): Promise<void> {
    this.addSql('drop table "portal_staff_invitation";')
  }
}
