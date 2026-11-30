import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, ProductStatus } from "@medusajs/framework/utils"
import { createProductsWorkflow, createShippingProfilesWorkflow } from "@medusajs/medusa/core-flows"
import { assertDemoSeedAllowed } from "../config/environment.cjs"
import { starterProducts } from "./starter-products"

export default async function seedStarterCatalog({ container }: ExecArgs) {
  assertDemoSeedAllowed(process.env)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const products = container.resolve(Modules.PRODUCT)
  const files = container.resolve(Modules.FILE)
  const fulfillment = container.resolve(Modules.FULFILLMENT)
  const photosRoot = resolve("../frontend/public/pride-catalog")
  const photos = new Map<string, string>()

  async function upload(filename: string) {
    const existing = photos.get(filename)
    if (existing) return existing
    const content = await readFile(resolve(photosRoot, filename))
    const file = await files.createFiles({
      filename, mimeType: "image/png", content: content.toString("base64"), access: "public",
    })
    photos.set(filename, file.url)
    return file.url
  }

  let [profile] = await fulfillment.listShippingProfiles({ type: "default" })
  if (!profile) {
    const { result } = await createShippingProfilesWorkflow(container).run({
      input: { data: [{ name: "Default shipping profile", type: "default" }] },
    })
    profile = result[0]
  }

  for (const [index, [title, description]] of starterProducts.entries()) {
    const number = index + 1
    const handle = `pride-starter-${number}`
    if ((await products.listProducts({ handle })).length) continue
    const filenames = [`imgPrideFibraForte${number}.png`, `hover-${Math.min(number, 11)}.png`]
    const images: { url: string; rank: number }[] = []
    for (const [rank, filename] of filenames.entries()) {
      images.push({ url: await upload(filename), rank })
    }
    const values = number === 4 ? ["Жёлтый", "Ассорти"] : ["Стандарт"]
    await createProductsWorkflow(container).run({
      input: { products: [{
        title, handle, description, images, thumbnail: images[0].url,
        status: ProductStatus.DRAFT,
        shipping_profile_id: profile.id,
        options: [{ title: "Исполнение", values }],
        variants: values.map((value, variantIndex) => ({
          title: value,
          sku: `PRIDE-START-${number}-${variantIndex + 1}`,
          manage_inventory: false,
          options: { Исполнение: value },
          metadata: { items_per_pack: number >= 5 && number <= 10 ? [1, 2, 3, 4, 5, 1][number - 5] : 1, packs_per_box: 40 },
          prices: [{ currency_code: "rub", amount: 1200 + number * 100 + variantIndex * 200 }],
        })),
      }] },
    })
    logger.info(`Created starter catalog draft ${handle}`)
  }
}
