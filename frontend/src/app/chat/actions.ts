"use server"

import { notFound, redirect } from "next/navigation"
import { chatApi, chatAttachmentError, chatCompanyId, chatOrderId } from "../../lib/chat"
import { portal, PortalError, session } from "../../lib/portal"

type SendResult = { sent?: boolean; error?: string }

export async function sendMessage(company: string | undefined, order: string | undefined, data: FormData): Promise<SendResult> {
  if (company && !chatCompanyId.test(company) || order && !chatOrderId.test(order)) notFound()
  const token = await session(company ? "user" : "customer")
  if (!token) redirect(company ? "/staff/login" : "/login")

  const content = data.get("text")
  const text = typeof content === "string" ? content.trim() : ""
  const file = data.get("attachment")
  const attachment = file instanceof File ? file : undefined
  if (text.length > 2000) return { error: "Сократите сообщение до 2000 символов." }
  if (!text && !attachment) return { error: "Введите сообщение или прикрепите файл." }
  const error = attachment && chatAttachmentError(attachment)
  if (error) return { error }
  const request_id = data.get("request_id")
  const copy_to = data.getAll("copy_to")
  const message = { request_id, text, ...(company && copy_to.length > 0 && { copy_to }), ...(order && { order_id: order }) }
  try {
    if (attachment) {
      await portal(chatApi(company) + "/attachments", { token, body: {
        ...message,
        filename: attachment.name,
        content_base64: Buffer.from(await attachment.arrayBuffer()).toString("base64"),
      } })
    } else {
      await portal(chatApi(company), { token, body: message })
    }
    return { sent: true }
  } catch (error) {
    if (error instanceof PortalError) {
      if (error.status === 401) redirect(company ? "/staff/login" : "/login")
      if ([403, 404].includes(error.status)) return { error: "Переписка недоступна. Проверьте доступ к компании и заказу." }
      if (error.status === 400) return { error: attachment
        ? "Файл не прошёл проверку. Проверьте формат и размер. Для изображений предел — 4096 пикселей по каждой стороне."
        : "Проверьте текст сообщения." }
      if (error.status === 409) return { error: "Сообщение с этим идентификатором уже сохранено. Обновите переписку." }
    }
    return { error: "Ответ не получен. Повторите отправку этого сообщения без изменений." }
  }
}


export async function recordRead(company: string | undefined, ids: string[]) {
  if (company !== undefined && !chatCompanyId.test(company)) notFound()
  const token = await session(company ? "user" : "customer")
  if (!token) redirect(company ? "/staff/login" : "/login")
  await portal(`${chatApi(company)}/read`, { token, body: { ids } })
}

export async function repeatCopy(company: string, id: string, data: FormData) {
  if (!chatCompanyId.test(company)) notFound()
  const token = await session("user")
  if (!token) redirect("/staff/login")
  try {
    await portal(`${chatApi(company)}/copies`, { token, body: {
      id, recipients: data.getAll("copy_to"), request_id: data.get("request_id"),
    } })
    return true
  } catch {
    return false
  }
}
