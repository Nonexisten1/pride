import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listChat, sendChat } from "../../../lib/company-chat"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json(await listChat(req, false))
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { message, created } = await sendChat(req, false)
  res.status(created ? 201 : 200).json({ message })
}
