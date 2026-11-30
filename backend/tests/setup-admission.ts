import { randomUUID } from "node:crypto"
import { writeFile } from "node:fs/promises"
import type { ExecArgs, IAuthModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { createUserAccountWorkflow, createCustomerAccountWorkflow } from "@medusajs/medusa/core-flows"
import { admission } from "../src/lib/admission"

export default async function setup({ container }: ExecArgs) {
  if (process.env.NODE_ENV === "production") throw new Error("Test fixtures cannot run in production")
  const run = randomUUID()
  const auth = container.resolve<IAuthModuleService>(Modules.AUTH)
  const service = admission(container)
  async function createEmployee(name: string) {
    const email = `test-staff-${name}-${run}@example.test`
    const password = `Test-${randomUUID()}`
    const registered = await auth.register("emailpass", { body: { email, password } })
    if (!registered.authIdentity) throw new Error("Fixture registration failed")
    const { result } = await createUserAccountWorkflow(container).run({ input: {
      authIdentityId: registered.authIdentity.id, userData: { email, first_name: "Test manager" },
    } })
    return { email, password, user_id: result.id }
  }
  const managers = []
  for (const name of ["a", "b"]) {
    const manager = await createEmployee(name)
    await service.createStaffMembers({ user_id: manager.user_id, role: "manager" })
    managers.push(manager)
  }
  const unassignedStaff = await createEmployee("unassigned")
  const unapproved = { email: `test-unapproved-${run}@example.test`, password: `Test-${randomUUID()}` }
  const registered = await auth.register("emailpass", { body: unapproved })
  if (!registered.authIdentity) throw new Error("Fixture registration failed")
  await createCustomerAccountWorkflow(container).run({ input: { authIdentityId: registered.authIdentity.id,
    customerData: { email: unapproved.email, first_name: "Unapproved test customer" } } })
  await writeFile(process.env.ADMISSION_FIXTURE_PATH ?? "../.tools/admission-fixtures.json", JSON.stringify({ managers, unapproved, unassignedStaff }), { mode: 0o600 })
  console.log("Synthetic admission fixtures prepared; credentials saved privately")
}
