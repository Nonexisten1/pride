import type { MedusaRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { readFavorites } from "./favorites"
import { parse } from "./admission"

const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  handle: z.string().min(1).max(200).optional(),
}).strict()

export const variantPriceFields = [
  "price_set.prices.amount", "price_set.prices.currency_code", "price_set.prices.rules_count",
  "price_set.prices.price_list_id", "price_set.prices.min_quantity", "price_set.prices.max_quantity",
] as const

type VariantPricing = {
  price_set?: { prices?: {
    amount: number | string
    currency_code: string
    rules_count: number
    price_list_id: string | null
    min_quantity: number | null
    max_quantity: number | null
  }[] }
}

export function baseRubKopecks(variant: VariantPricing) {
  const prices = (variant.price_set?.prices ?? []).filter(price => price.currency_code === "rub" &&
    price.rules_count === 0 && price.price_list_id == null && price.min_quantity == null && price.max_quantity == null)
  const amount = Number(prices[0]?.amount)
  const kopecks = Math.round(amount * 100)
  return prices.length === 1 && Number.isSafeInteger(kopecks) && kopecks >= 0 && amount === kopecks / 100
    ? kopecks : null
}

type CatalogProduct = {
  id: string
  title: string
  handle: string
  description: string | null
  thumbnail: string | null
  variants: (VariantPricing & { id: string; title: string; sku: string | null })[]
}

export async function listCatalog(req: MedusaRequest) {
  const { limit, offset, handle, favorites } = parse(pagination.extend({ favorites: z.literal("1").optional() }), req.query)
  const ids = favorites ? (await readFavorites(req)).product_ids : undefined
  if (ids?.length === 0) return { products: [], currency_code: "rub", count: 0, limit, offset }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data, metadata } = await query.graph({
    entity: "product",
    fields: ["id", "title", "handle", "description", "thumbnail", "variants.id", "variants.title", "variants.sku",
      ...variantPriceFields.map(field => `variants.${field}` as const)],
    filters: { status: "published", ...(ids ? { id: ids } : {}), ...(handle ? { handle } : {}) },
    pagination: { skip: offset, take: limit, order: { id: "DESC" } },
  })
  const products = (data as unknown as CatalogProduct[]).map(({ variants, ...product }) => ({
    ...product,
    variants: variants.map(variant => ({ id: variant.id, title: variant.title, sku: variant.sku,
      unit_amount_kopecks: baseRubKopecks(variant) })),
  }))
  return { products, currency_code: "rub", count: metadata!.count, limit, offset }
}

type ProductImage = { id: string; url: string; rank: number; metadata?: Record<string, unknown> | null }

type PublicCatalogSource = Pick<CatalogProduct, "id" | "title" | "handle" | "description"> & {
  metadata?: Record<string, unknown> | null
  categories?: {
    id: string
    name: string
    rank: number
    is_active: boolean
    is_internal: boolean
    parent_category_id: string | null
  }[]
  images: ProductImage[]
  variants: (CatalogProduct["variants"][number] & {
    metadata?: Record<string, unknown> | null
    options?: { id: string; value: string; option?: { title: string } | null; metadata?: Record<string, unknown> | null }[]
    images?: ProductImage[]
  })[]
}

function publicImage(image: ProductImage) {
  try {
    const url = new URL(image.url)
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null
    const alt = image.metadata?.alt
    return { url: url.href, alt: typeof alt === "string" ? alt : null }
  } catch {
    return null
  }
}

function publicImages(images: ProductImage[]) {
  return [...images].sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))
    .map(publicImage).filter(image => image !== null)
}

function publicVariant(variant: PublicCatalogSource["variants"][number], productMetadata?: PublicCatalogSource["metadata"]) {
  const option = variant.options?.find(value => value.option?.title === "Фасовка")
  const packaging = [variant.metadata, option?.metadata, productMetadata].find(metadata =>
    metadata != null &&
    (Object.prototype.hasOwnProperty.call(metadata, "items_per_pack") ||
      Object.prototype.hasOwnProperty.call(metadata, "packs_per_box")))
  const items = packaging?.items_per_pack
  const packs = packaging?.packs_per_box
  const sku = variant.sku?.trim()
  if (!sku || baseRubKopecks(variant) === null ||
    typeof items !== "number" || !Number.isSafeInteger(items) || items < 1 ||
    typeof packs !== "number" || !Number.isSafeInteger(packs) || packs < 1 ||
    !Number.isSafeInteger(items * packs)) return null
  const color = variant.options?.find(value => value.value.trim() &&
    ["цвет", "color"].includes(value.option?.title.trim().toLowerCase() ?? ""))
  const hex = color?.metadata?.hex
  const images = publicImages(variant.images ?? [])
  return {
    id: variant.id, title: variant.title, sku,
    items_per_pack: items, packs_per_box: packs, items_per_box: items * packs,
    ...(color && { color: { id: color.id, label: color.value.trim(),
      hex: typeof hex === "string" && /^#[0-9a-f]{6}$/i.test(hex) ? hex : null } }),
    ...(images.length > 0 && { images }),
  }
}

function publicProduct(product: PublicCatalogSource) {
  const { id, title, handle, description } = product
  const images = publicImages(product.images)
  const variants = product.variants.map(variant => publicVariant(variant, product.metadata))
  if (!title.trim() || !images.length || !variants.length || variants.some(variant => variant === null)) return null
  const categories = (product.categories ?? [])
    .filter(category => category.is_active && !category.is_internal && category.parent_category_id === null)
    .map(({ id, name, rank }) => ({ id, name, rank }))
  return { id, title, handle, description, images, variants, categories }
}

export async function listPublicCatalog(req: MedusaRequest) {
  const { limit, offset, handle } = parse(pagination, req.query)
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data, metadata } = await query.graph({
    entity: "product",
    fields: ["id", "title", "handle", "description", "metadata", "images.id", "images.url", "images.rank", "images.metadata",
      "categories.id", "categories.name", "categories.rank", "categories.is_active", "categories.is_internal",
      "categories.parent_category_id",
      "variants.id", "variants.title", "variants.sku", "variants.metadata",
      "variants.options.id", "variants.options.value", "variants.options.metadata", "variants.options.option.title",
      "variants.images.id", "variants.images.url", "variants.images.rank", "variants.images.metadata",
      ...variantPriceFields.map(field => `variants.${field}` as const)],
    filters: { status: "published", ...(handle ? { handle } : {}) },
    pagination: { skip: offset, take: limit, order: { id: "DESC" } },
  })
  return {
    products: (data as unknown as PublicCatalogSource[]).map(publicProduct).filter(product => product !== null),
    next_offset: offset + limit < (metadata?.count ?? 0) ? offset + limit : null,
  }
}
