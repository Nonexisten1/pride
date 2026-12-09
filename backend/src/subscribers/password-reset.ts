import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { passwordMailEvent, sendPasswordMail, type PasswordRequest } from "../lib/password-mail"

export default async function passwordReset({ event, container }: SubscriberArgs<PasswordRequest>) {
  await sendPasswordMail(container, event.data)
}

export const config: SubscriberConfig = { event: passwordMailEvent, context: { subscriberId: "pride-password-reset" } }
