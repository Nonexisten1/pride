import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listChat, sendChat } from "../../../../../../lib/company-chat"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store")
  res.json(await listChat(req, true))
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store")
  const { message, created } = await sendChat(req, true)
  res.status(created ? 201 : 200).json({ message })
}
