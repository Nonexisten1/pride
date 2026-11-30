import { model } from "@medusajs/framework/utils"

export default model.define("portal_staff_member", {
  id: model.id({ prefix: "pst" }).primaryKey(),
  user_id: model.text().unique(),
  role: model.enum(["administrator", "manager"]),
})
