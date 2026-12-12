import type { ExecArgs } from "@medusajs/framework/types"
import { locked } from "../lib/admission"
import { portalDb } from "../lib/portal-db"
import { migrateAttachment, privateRoot } from "../lib/private-files"

export default async function migrateChatFiles({ container }: ExecArgs) {
  const db = portalDb(container)
  const root = await privateRoot()
  for (;;) {
    const moved = await locked(container, "private-files", async () => {
      const messages = () => db("portal_chat_message").whereNull("private_files").whereNotNull("attachment_data")
      const row = await messages().orderBy("id").first()
      if (!row) return false
      await migrateAttachment(root, row, async files => {
        await messages().where({ id: row.id }).update({ private_files: files })
      })
      return true
    })
    if (!moved) break
  }
}
