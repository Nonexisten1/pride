import { randomUUID } from "node:crypto"
import { writeFile } from "node:fs/promises"
import type { ExecArgs, IAuthModuleService } from "@medusajs/framework/types"
import { Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createCustomerAccountWorkflow, createProductCategoriesWorkflow, createProductsWorkflow, createUserAccountWorkflow,
} from "@medusajs/medusa/core-flows"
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
      authIdentityId: registered.authIdentity.id, userData: { email: name === "unassigned" ? email.toUpperCase() : email, first_name: "Test manager" },
    } })
    return { email, password, user_id: result.id }
  }
  async function createCustomer(name: string) {
    const email = `test-${name}-${run}@example.test`
    const password = `Test-${randomUUID()}`
    const registered = await auth.register("emailpass", { body: { email, password } })
    if (!registered.authIdentity) throw new Error("Fixture registration failed")
    const { result } = await createCustomerAccountWorkflow(container).run({ input: {
      authIdentityId: registered.authIdentity.id, customerData: { email, first_name: "Test customer" },
    } })
    return { email, password, customer_id: result.id }
  }
  const managers = []
  for (const name of ["a", "b"]) {
    const manager = await createEmployee(name)
    await service.createStaffMembers({ user_id: manager.user_id, role: "manager" })
    managers.push(manager)
  }
  const recoveryAdmin = await createEmployee("recovery-admin")
  await service.createStaffMembers({ user_id: recoveryAdmin.user_id, role: "administrator" })
  const unassignedStaff = await createEmployee("unassigned")
  const { email, password } = await createCustomer("unapproved")
  const unapproved = { email, password }
  const approvedBuyer = await createCustomer("approved")
  const secondBuyer = await createCustomer("second-buyer")
  const company = await service.createCompanies({
    email: approvedBuyer.email, full_name: "Test buyer", phone: "+70000000000", company_name: "Test company",
    position: "Buyer", company_location: "Moscow", status: "approved", manager_id: managers[0].user_id,
    callback_from: new Date(), callback_until: new Date(Date.now() + 60 * 60 * 1000), callback_timezone: "Europe/Moscow",
  })
  await service.createCompanyMembers([approvedBuyer, secondBuyer].map(buyer => ({
    company_id: company.id, customer_id: buyer.customer_id, email: buyer.email,
  })))

  const orderProducts = [
    { title: `Тестовая салфетка ${run.slice(0, 8)}`, category: "Салфетки", amount: 0.01 },
    { title: `Тестовая щётка ${run.slice(0, 8)}`, category: "Щётки", amount: 149999.98 },
  ]
  const { result: categories } = await createProductCategoriesWorkflow(container).run({ input: {
    product_categories: orderProducts.map(({ category }, index) => ({
      name: category, handle: `browser-order-category-${index}-${run}`, is_active: true,
    })),
  } })
  const variantTitle = "Коробка"
  const storefront = process.env.FRONTEND_SMOKE_URL ?? "http://127.0.0.1:3000"
  await createProductsWorkflow(container).run({ input: {
    products: orderProducts.map(({ title, amount }, index) => ({
      title, handle: `browser-order-product-${index}-${run}`,
      status: ProductStatus.PUBLISHED, category_ids: [categories[index].id],
      images: [{ url: new URL(`/pride-catalog/imgPrideFibraForte${index + 1}.png`, storefront).href, rank: 0 }],
      options: [{ title: "Фасовка", values: [variantTitle] }],
      variants: [{
        title: variantTitle, sku: `ORDER-${index}-${run}`, manage_inventory: false,
        options: { Фасовка: variantTitle }, prices: [{ amount, currency_code: "rub" }],
        metadata: { items_per_pack: 1, packs_per_box: 1 },
      }],
    })),
  } })
  const orderLines = orderProducts.map(({ title }) => `${title} · ${variantTitle}`)
  await writeFile(process.env.ADMISSION_FIXTURE_PATH ?? "../.tools/admission-fixtures.json",
    JSON.stringify({ managers, recoveryAdmin, unapproved, unassignedStaff, approvedBuyer, secondBuyer, orderLines }), { mode: 0o600 })
  console.log("Synthetic admission fixtures prepared; credentials saved privately")
}
