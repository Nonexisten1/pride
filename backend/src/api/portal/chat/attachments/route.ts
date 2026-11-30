import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { downloadChatAttachment, sendChat } from "../../../../lib/company-chat"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  await downloadChatAttachment(req, res, false)
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { message, created } = await sendChat(req, false, true)
  res.status(created ? 201 : 200).json({ message })
}
