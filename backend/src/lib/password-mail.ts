import { createHash } from "node:crypto"
import type { IEventBusModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, ModulesSdkUtils } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { generateResetPasswordTokenWorkflow } from "@medusajs/medusa/core-flows"
import { createTransport } from "nodemailer"
import { smtpConfig as passwordMailConfig } from "./smtp-config"
import { parse } from "./admission"
import { resetRecipient } from "./passwords"

export const passwordMailEvent = "pride.password.requested"
export const passwordMailAudience = "pride-password-email"
const requestBody = z.object({ email: z.string().trim().email().max(254).toLowerCase(), actor: z.enum(["customer", "user"]) }).strict()
export type PasswordRequest = z.infer<typeof requestBody>

export { passwordMailConfig }

export async function requestPasswordMail(scope: MedusaContainer, data: unknown, ip: string) {
  const request = parse(requestBody, data)
  if (!passwordMailConfig(process.env)) return
  const db = scope.resolve<ReturnType<typeof ModulesSdkUtils.createPgConnection>>(ContainerRegistrationKeys.PG_CONNECTION)
  await db("portal_password_request_rate").where("expires_at", "<", db.fn.now()).delete()
  for (const [value, limit] of [[`ip:${ip}`, 30], [`email:${request.email}`, 3]] as const) {
    const key = createHash("sha256").update(value).digest("hex")
    const result = await db.raw(`insert into portal_password_request_rate (id, hits, expires_at)
      values (?, 1, now() + interval '15 minutes')
      on conflict (id) do update set hits = portal_password_request_rate.hits + 1
      where portal_password_request_rate.hits < ? returning id`, [key, limit])
    if (!result.rows.length) return
  }
  await scope.resolve<IEventBusModuleService>(Modules.EVENT_BUS).emit({ name: passwordMailEvent, data: request })
}

export async function sendPasswordMail(container: MedusaContainer, { email, actor }: PasswordRequest) {
  const config = passwordMailConfig(process.env)
  if (!config) return
  const id = await resetRecipient(container, actor, email)
  if (!id) return
  const { projectConfig: { http } } = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
  const { result: token } = await generateResetPasswordTokenWorkflow(container).run({ input: {
    entityId: email, actorType: actor, actor_id: id, provider: "emailpass", secret: http.jwtSecret,
    jwtOptions: { ...http.jwtOptions, audience: passwordMailAudience },
  } })
  const link = new URL("/reset-password", config.origin)
  link.hash = new URLSearchParams({ token, actor }).toString()
  try {
    await createTransport({ ...config.transport, requireTLS: true }).sendMail({
      from: config.from, to: email, subject: "Восстановление пароля Pride",
      text: `Чтобы установить новый пароль, откройте ссылку в течение 15 минут:\n${link.href}\n\nЕсли вы не запрашивали сброс, проигнорируйте письмо.`,
    })
  } catch {
    throw new Error("Could not send Pride password reset email")
  }
}
