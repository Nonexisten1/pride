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
  const to = destination(email, env, config.local)
  if (!to) return "blocked"

  const manager = role === "manager"
  const link = new URL(manager ? "/staff/activate" : "/activate", config.origin)
  link.hash = token
  const title = manager ? "Приглашение в кабинет менеджера Pride" : "Приглашение в кабинет компании Pride"
  const expiry = expiresAt.toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })
  const notice = `Ссылка действует до ${expiry} МСК. Не пересылайте её другим людям.`
  const prefix = env.EMAIL_DELIVERY_MODE === "capture" ? "" : "[STAGING] "
  const transport = createTransport({ ...config.transport, requireTLS: !config.local })
  await transport.sendMail({
    from: config.from, to, subject: prefix + title, textEncoding: "base64",
    text: `${title}\n\nОткройте ссылку и установите пароль:\n${link.href}\n\n${notice}`,
    html: `<h1>${title}</h1><p><a href="${link.href}">Установить пароль</a></p><p>${notice}</p>`,
  })
  return "sent"
}
