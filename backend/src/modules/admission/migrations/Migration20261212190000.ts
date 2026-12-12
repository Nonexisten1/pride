import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261212190000 extends Migration {
  override async up(): Promise<void> {
    this.addSql("alter table portal_chat_message add column private_files jsonb")
  }
}
