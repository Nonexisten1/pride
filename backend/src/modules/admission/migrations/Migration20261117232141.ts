import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261117232141 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "portal_chat_message" add column if not exists "attachment_name" text null, add column if not exists "attachment_size" integer null, add column if not exists "attachment_data" text null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "portal_chat_message" drop column if exists "attachment_name", drop column if exists "attachment_size", drop column if exists "attachment_data";`);
  }

}
