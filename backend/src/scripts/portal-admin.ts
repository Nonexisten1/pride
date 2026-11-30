import type { ExecArgs, IUserModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { admission } from "../lib/admission"

export default async function portalAdmin({ container, args }: ExecArgs) {
  const email = args[0] || process.env.SMOKE_ADMIN_EMAIL
  if (!email) throw new Error("Pass the email of the existing administrator")
  const [user] = await container.resolve<IUserModuleService>(Modules.USER).listUsers({ email })
  if (!user) throw new Error("Existing Medusa user not found")
  const service = admission(container)
  const [existing] = await service.listStaffMembers({ user_id: user.id })
  if (existing) await service.updateStaffMembers({ id: existing.id, role: "administrator" })
  else await service.createStaffMembers({ user_id: user.id, role: "administrator" })
  console.log("Portal administrator configured")
}
