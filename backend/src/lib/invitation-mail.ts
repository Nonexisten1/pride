import { z } from "@medusajs/framework/zod"
import { createTransport } from "nodemailer"
import { smtpConfig } from "./smtp-config"

type Invitation = {
  role: "customer" | "manager"
  email: string
  token: string
  expiresAt: Date
}

const mailbox = z.string().email().max(254)

function destination(email: string, env: NodeJS.ProcessEnv, local: boolean) {
  if (!mailbox.safeParse(email).success) return
  switch (env.EMAIL_DELIVERY_MODE) {
    case "capture":
      return local ? email : undefined
    case "allowlist": {
      const allowed = env.EMAIL_ALLOWED_RECIPIENTS?.split(",").map(item => item.trim().toLowerCase())
      return allowed?.includes(email.toLowerCase()) ? email : undefined
    }
    case "redirect": {
      const target = mailbox.safeParse(env.EMAIL_REDIRECT_TO)
      return target.success ? target.data : undefined
    }
  }
}

export async function sendInvitationMail(invitation: Invitation, env: NodeJS.ProcessEnv) {
  const { role, email, token, expiresAt } = invitation
  if (!(expiresAt.getTime() > Date.now())) return "expired"
  if (!/^[a-f0-9]{64}$/.test(token)) return "blocked"
  const config = smtpConfig(env)
  if (!config) return "blocked"
  const manager = role === "manager"
  const link = new URL(manager ? "/staff/activate" : "/activate", config.origin)
  link.hash = token
  const title = manager ? "Приглашение в кабинет менеджера Pride" : "Приглашение в кабинет компании Pride"
  const expiry = expiresAt.toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })
  const notice = `Ссылка действует до ${expiry} МСК. Не пересылайте её другим людям.`
  return sendPortalMail(email, env, title, {
    text: `${title}\n\nОткройте ссылку и установите пароль:\n${link.href}\n\n${notice}`,
    html: `<h1>${title}</h1><p><a href="${link.href}">Установить пароль</a></p><p>${notice}</p>`,
  })
}

const titles = {
  application: "Новая заявка на сотрудничество", application_approved: "Заявка на сотрудничество одобрена",
  application_rejected: "Заявка на сотрудничество отклонена", submitted: "Заявка на заказ получена",
  proposal: "Новое дополнительное предложение", accepted: "Дополнительное предложение принято",
  rejected: "Дополнительное предложение отклонено", confirmed: "Заказ подтверждён", paid: "Оплата получена",
  shipped: "Заказ отправлен", documents_sent: "Документы отправлены",
  password: "Пароль изменён", disabled: "Доступ к кабинету отключён",
}

export type EventTask = { event: keyof typeof titles; email: string; invitation_id: string; owner_id?: string }

export async function sendEventMail(task: EventTask, env: NodeJS.ProcessEnv) {
  const { event, email, invitation_id: id } = task
  const title = event === "application" && !task.owner_id ? "Заявка на сотрудничество получена" : titles[event]
  const personal = event === "password" || event === "disabled"
  const detail = personal ? "Если вы не ожидали этого, свяжитесь с поддержкой Pride."
    : `${event.startsWith("application") ? "Заявка" : "Заказ"} ${id}`
  return sendPortalMail(email, env, `Pride: ${title}`, {
    text: `${title}\n\n${detail}`, html: `<h1>${title}</h1><p>${detail.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</p>`,
  })
}

type ChatTask = {
  email: string; event: "digest" | "copy"
  entries: { text: string; attachment_name: string | null; attachment_data: string | null }[]
}

export async function sendChatMail({ email, event, entries }: ChatTask, env: NodeJS.ProcessEnv) {
  const title = event === "copy" ? "Копия сообщения менеджера" : "Непрочитанные сообщения"
  const text = entries.map(row => [row.text, row.attachment_name].filter(Boolean).join("\n")).join("\n\n")
  const safe = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  return sendPortalMail(email, env, `Pride: ${title}`, {
    text, html: `<h1>${title}</h1><p>${safe.replaceAll("\n", "<br>")}</p>`,
    attachments: event === "digest" ? [] : entries.flatMap(row => row.attachment_name && row.attachment_data
      ? [{ filename: row.attachment_name, content: Buffer.from(row.attachment_data, "base64") }] : []),
  })
}

async function sendPortalMail(email: string, env: NodeJS.ProcessEnv, title: string, body: { text: string; html: string; attachments?: { filename: string; content: Buffer }[] }) {
  const config = smtpConfig(env)
  if (!config) return "blocked"
  const to = destination(email, env, config.local)
  if (!to) return "blocked"

  const prefix = env.EMAIL_DELIVERY_MODE === "capture" ? "" : "[STAGING] "
  const transport = createTransport({ ...config.transport, requireTLS: !config.local })
  await transport.sendMail({
    from: config.from, to, subject: prefix + title, textEncoding: "base64",
    ...body,
  })
  return "sent"
}
