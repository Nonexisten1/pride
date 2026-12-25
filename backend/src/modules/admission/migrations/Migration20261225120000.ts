import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261225120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table portal_order_request
      add column order_number serial not null unique,
      add column received_at timestamptz`)
  }
}
