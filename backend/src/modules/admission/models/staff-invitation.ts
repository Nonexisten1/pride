import { model } from "@medusajs/framework/utils"

export default model.define("portal_staff_invitation", {
  id: model.id({ prefix: "psi" }).primaryKey(),
  email: model.text().unique(),
  token_hash: model.text().unique().nullable(),
  expires_at: model.dateTime(),
})
