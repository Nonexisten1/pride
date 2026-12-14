import type { DocumentMail } from "./documents"
import { prepareLetters } from "./document-policy"
import { join } from "node:path"
import { loadPrivateFile, type AttachmentSet } from "./private-files"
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

export function blockedReason(email: string, env: NodeJS.ProcessEnv) {
  const config = smtpConfig(env)
  if (!config) return "smtp_config"
  if (!mailbox.safeParse(email).success) return "invalid_email"
  if (env.EMAIL_DELIVERY_MODE === "allowlist" && !destination(email, env, config.local)) return "not_allowed"
  return "delivery_policy"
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
  entries: { text: string; attachment_name: string | null; attachment_data: string | null; private_files?: AttachmentSet | null }[]
}

export async function sendChatMail({ email, event, entries }: ChatTask, env: NodeJS.ProcessEnv) {
  const title = event === "copy" ? "Копия сообщения менеджера" : "Непрочитанные сообщения"
  const attachments: { filename: string; content: Buffer }[] = []
  const lines: string[] = []
  for (const row of entries) {
    const files = row.private_files?.items
    const names = files ? files.map(file => file.filename) : [row.attachment_name]
    lines.push([row.text, ...names].filter(Boolean).join("\n"))
    if (event !== "copy") continue
    if (files) {
      const root = env.PRIVATE_FILES_ROOT || join(process.cwd(), ".private-files")
      try {
        for (const file of files) attachments.push({ filename: file.filename, content: await loadPrivateFile(root, file) })
      } catch (cause) {
        throw Object.assign(new Error("Private attachment unavailable"), { cause, code: "EPRIVATEFILE" })
      }
    } else if (row.attachment_name && row.attachment_data) {
      attachments.push({ filename: row.attachment_name, content: Buffer.from(row.attachment_data, "base64") })
    }
  }
  const text = lines.join("\n\n")
  const safe = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  return sendPortalMail(email, env, `Pride: ${title}`, {
    text, html: `<h1>${title}</h1><p>${safe.replaceAll("\n", "<br>")}</p>`,
    attachments,
  })
}

async function sendPortalMail(email: string, env: NodeJS.ProcessEnv, title: string, body: { text: string; html: string; attachments?: { filename: string; content: Buffer }[] }) {
  const config = smtpConfig(env)
  if (!config) return "blocked"
  const to = destination(email, env, config.local)
  if (!to) return "blocked"

  const prefix = env.EMAIL_DELIVERY_MODE === "capture" ? "" : "[STAGING] "
  const transport = createTransport({ ...config.transport, requireTLS: !config.local })
  const message = { from: config.from, to, subject: prefix + title, text: body.text, html: body.html }
  if (body.attachments?.length) {
    const letters = await prepareLetters(message, body.attachments, Number(env.EMAIL_MESSAGE_BYTES ?? 25 * 1024 ** 2))
    for (const [index, raw] of letters.entries()) {
      try {
        await transport.sendMail({ envelope: { from: config.from, to }, raw })
      } catch (cause) {
        if (index === 0) throw cause
        // Retrying the whole task would duplicate the already accepted parts.
        throw Object.assign(new Error("Partial SMTP acceptance"), { cause, code: "EPARTIALMAIL" })
      }
    }
  } else {
    await transport.sendMail({ ...message, textEncoding: "base64" })
  }
  return "sent"
}

export async function sendDocumentMail({ email, document }: { email: string; document: DocumentMail }, env: NodeJS.ProcessEnv) {
  const title = document.cancelled ? "Документ аннулирован" : document.version > 1 ? "Документ заменён" : "Новый документ"
  const text = `${title}: ${document.category}, версия ${document.version}`
  if (document.cancelled) return sendPortalMail(email, env, `Pride: ${title}`, { text, html: `<p>${text}</p>` })
  const config = smtpConfig(env)
  if (!config) return "blocked"
  const to = destination(email, env, config.local)
  if (!to) return "blocked"
  const root = env.PRIVATE_FILES_ROOT || join(process.cwd(), ".private-files")
  const content = await loadPrivateFile(root, document.file).catch(cause => {
    throw Object.assign(new Error("Private document unavailable"), { cause, code: "EPRIVATEFILE" })
  })
  const prefix = env.EMAIL_DELIVERY_MODE === "capture" ? "" : "[STAGING] "
  const from = config.from
  const [raw] = await prepareLetters({ from, to, subject: `${prefix}Pride: ${title}`, text, html: `<p>${text}</p>` },
    [{ filename: document.file.filename, content }], Number(env.EMAIL_MESSAGE_BYTES ?? 25 * 1024 ** 2))
  const transport = createTransport({ ...config.transport, requireTLS: !config.local })
  await transport.sendMail({ envelope: { from, to }, raw })
  return "sent"
}
