"use server"

import { notFound, redirect } from "next/navigation"
import { chatCompanyId } from "../../lib/chat"
import { command, documentApi, type Action, type Target } from "../../lib/documents"
import { portal, PortalError, session } from "../../lib/portal"

export async function saveDocument(company: string, action: Action, target: Target, data: FormData) {
  if (!chatCompanyId.test(company)) notFound()
  const token = await session("user")
  if (!token) redirect("/staff/login")
  const file = data.get("file")
  const upload = file instanceof File && file.size ? {
    filename: file.name, content_base64: Buffer.from(await file.arrayBuffer()).toString("base64"),
  } : undefined
  try {
    await portal(documentApi(company), { token, body: { ...command(action, data, target), upload } })
    return null
  } catch (error) {
    if (error instanceof PortalError && error.status === 401) redirect("/staff/login")
    return error instanceof PortalError && error.status === 400 ? "Проверьте файл, категорию и получателей." :
      "Не удалось подтвердить сохранение. Проверьте историю документа перед повторной отправкой."
  }
}
