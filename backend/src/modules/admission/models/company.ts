import { model } from "@medusajs/framework/utils"

export default model.define("portal_company", {
  id: model.id({ prefix: "pco" }).primaryKey(),
  email: model.text(),
  inn: model.text().unique().nullable(),
  full_name: model.text(),
  phone: model.text(),
  company_name: model.text(),
  position: model.text(),
  company_location: model.text(),
  callback_from: model.dateTime(),
  callback_until: model.dateTime(),
  callback_timezone: model.text(),
  status: model.enum(["pending", "approved", "rejected"]).default("pending"),
  manager_id: model.text().nullable(),
  decided_by: model.text().nullable(),
})
