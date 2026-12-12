import type { MedusaContainer } from "@medusajs/framework/types"
import { deliverNextInvitation, recoverInterruptedInvitations } from "../lib/invitation-outbox"
import { portalDb } from "../lib/portal-db"

export default async function sendInvitations(container: MedusaContainer) {
  if (!process.env.EMAIL_DELIVERY_MODE || process.env.EMAIL_RECOVERY_PAUSED === "true") return
  const db = portalDb(container)
  await recoverInterruptedInvitations(db)
  for (let count = 0; count < 20; count++) {
    if (!await deliverNextInvitation(db, process.env)) break
  }
}

export const config = { name: "pride-invitation-mail", schedule: "*/10 * * * * *" }
