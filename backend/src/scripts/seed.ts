import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, ProductStatus } from "@medusajs/framework/utils"
import { createProductsWorkflow, createShippingProfilesWorkflow } from "@medusajs/medusa/core-flows"
import { assertDemoSeedAllowed } from "../config/environment.cjs"

export default async function seed({ container }: ExecArgs) {
  assertDemoSeedAllowed(process.env)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const products = container.resolve(Modules.PRODUCT)
  const existing = await products.listProducts({ handle: "pride-demo-product" })
  if (existing.length) {
    logger.info(`Demo product already exists: ${existing[0].id}`)
    return
  }

  const fulfillment = container.resolve(Modules.FULFILLMENT)
  let [profile] = await fulfillment.listShippingProfiles({ type: "default" })
  if (!profile) {
    const { result } = await createShippingProfilesWorkflow(container).run({
      input: { data: [{ name: "Default shipping profile", type: "default" }] },
    })
    profile = result[0]
  }

  // shortcut: sequential local seed only; use a locked import workflow before concurrent catalog imports.
  const { result } = await createProductsWorkflow(container).run({
    input: {
      products: [{
        title: "Демонстрационный товар",
        handle: "pride-demo-product",
        description: "Только для локальной проверки. Не является товаром из 1С.",
        status: ProductStatus.DRAFT,
        shipping_profile_id: profile.id,
        options: [{ title: "Комплектация", values: ["Стандарт"] }],
        variants: [{
          title: "Стандарт",
          sku: "PRIDE-DEMO-001",
          manage_inventory: false,
          options: { Комплектация: "Стандарт" },
          prices: [{ currency_code: "rub", amount: 1000 }],
        }],
      }],
    },
  })
  logger.info(`Demo product created: ${result[0].id}`)
}
