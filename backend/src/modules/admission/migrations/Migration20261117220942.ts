import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261117220942 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "portal_order_request" drop constraint if exists "portal_order_request_status_check";`);

    this.addSql(`alter table if exists "portal_order_request" add column if not exists "paid_by" text null, add column if not exists "paid_at" timestamptz null, add column if not exists "shipped_by" text null, add column if not exists "shipped_at" timestamptz null, add column if not exists "documents_sent_by" text null, add column if not exists "documents_sent_at" timestamptz null;`);
    this.addSql(`alter table if exists "portal_order_request" add constraint "portal_order_request_status_check" check("status" in ('submitted', 'confirmed', 'paid', 'shipped'));`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "portal_order_request" drop constraint if exists "portal_order_request_status_check";`);

    this.addSql(`alter table if exists "portal_order_request" drop column if exists "paid_by", drop column if exists "paid_at", drop column if exists "shipped_by", drop column if exists "shipped_at", drop column if exists "documents_sent_by", drop column if exists "documents_sent_at";`);

    this.addSql(`alter table if exists "portal_order_request" add constraint "portal_order_request_status_check" check("status" in ('submitted', 'confirmed'));`);
  }

}
