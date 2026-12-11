import { model } from "@medusajs/framework/utils"

export default model.define("portal_company_member", {
  id: model.id({ prefix: "pcmb" }).primaryKey(),
  company_id: model.text(),
  email: model.text(),
  customer_id: model.text().unique().nullable(),
  cart_state: model.json().nullable(),
  favorite_product_ids: model.json().nullable(),
  disabled_at: model.dateTime().nullable(),
  invitation_hash: model.text().unique().nullable(),
  invitation_expires_at: model.dateTime().nullable(),
}).indexes([{ on: ["company_id", "email"], unique: true }])
