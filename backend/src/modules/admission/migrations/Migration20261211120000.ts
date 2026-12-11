import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261211120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table portal_company_member add column cart_state jsonb, add column favorite_product_ids jsonb;`)
  }
}
