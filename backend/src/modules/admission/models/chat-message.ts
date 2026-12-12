import { model } from "@medusajs/framework/utils"

export default model.define("portal_chat_message", {
  id: model.id({ prefix: "pcm" }).primaryKey(),
  company_id: model.text(),
  order_id: model.text().nullable(),
  request_id: model.text(),
  actor_id: model.text(),
  sender_type: model.enum(["customer", "manager"]),
  text: model.text(),
  copy_to: model.json().nullable(),
  attachment_name: model.text().nullable(),
  attachment_size: model.number().nullable(),
  private_files: model.json().nullable(),
  attachment_data: model.text().nullable(),
}).indexes([
  { on: ["company_id", "sender_type", "actor_id", "request_id"], unique: true },
  { on: ["company_id", "created_at", "id"] },
])
