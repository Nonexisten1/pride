import { model } from "@medusajs/framework/utils"

export default model.define("portal_order_request", {
  id: model.id({ prefix: "por" }).primaryKey(),
  order_number: model.autoincrement().unique(),
  received_at: model.dateTime().nullable(),
  company_id: model.text(),
  author_id: model.text().nullable(),
  request_id: model.text(),
  items: model.json(),
  proposal: model.json().nullable(),
  total_kopecks: model.bigNumber(),
  status: model.enum(["submitted", "confirmed", "paid", "shipped"]).default("submitted"),
  confirmed_by: model.text().nullable(),
  confirmed_at: model.dateTime().nullable(),
  paid_by: model.text().nullable(),
  paid_at: model.dateTime().nullable(),
  shipped_by: model.text().nullable(),
  shipped_at: model.dateTime().nullable(),
  documents_sent_by: model.text().nullable(),
  documents_sent_at: model.dateTime().nullable(),
}).indexes([{ on: ["company_id", "request_id"], unique: true }])
