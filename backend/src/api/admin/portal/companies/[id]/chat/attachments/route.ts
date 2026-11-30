import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { downloadChatAttachment, sendChat } from "../../../../../../../lib/company-chat"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  await downloadChatAttachment(req, res, true)
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store")
  const { message, created } = await sendChat(req, true, true)
  res.status(created ? 201 : 200).json({ message })
}
