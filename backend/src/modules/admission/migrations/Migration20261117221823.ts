import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261117221823 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "portal_order_request" add column if not exists "proposal" jsonb null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "portal_order_request" drop column if exists "proposal";`);
  }

}
