import type { MedusaContainer } from "@medusajs/framework/types"
import { cleanMailLog } from "../lib/mail-log"
import { portalDb } from "../lib/portal-db"

export default async function expireMailHistory(container: MedusaContainer) {
  if (process.env.EMAIL_RECOVERY_PAUSED === "true") return
  const db = portalDb(container)
  if (await db("portal_mail_control").where({ paused: false }).whereRaw("approved_table = tableoid").first()) {
    await cleanMailLog(db)
  }
}

export const config = { name: "pride-mail-retention", schedule: "15 2 * * *" }
