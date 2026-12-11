import Image from "next/image"
import Link from "next/link"
import { redirect } from "next/navigation"
import { portal, PortalError, session, type CustomerAccount } from "../../lib/portal"
import type { PublicCatalogPage } from "../../lib/public-catalog"
import { rub } from "../../lib/orders"
import { orderDraftKeys } from "../../lib/order-draft-key"
import { limit, pageOffset, Pagination } from "../pagination"
import { AddLine, OrderDraft } from "./draft"

type Product = {
  id: string
  title: string
  description: string | null
  thumbnail: string | null
  variants: { id: string; title: string; sku: string | null; unit_amount_kopecks: number | null }[]
}

function photoUrl(thumbnail: string | null) {
  if (!thumbnail) return null
  try {
    const url = new URL(thumbnail)
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {
    return null
  }
  return null
}

type CatalogPage = { products: Product[]; count: number }

async function publicVariantIds() {
  const ids = new Set<string>()
  let offset: number | null = 0
  do {
    const page: PublicCatalogPage = await portal(`/portal/public-catalog?limit=100&offset=${offset}`)
    for (const product of page.products) {
      for (const variant of product.variants) ids.add(variant.id)
    }
    offset = page.next_offset
  } while (offset !== null)
  return ids
}

export default async function Catalog({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const token = await session("customer")
  if (!token) redirect("/products")
  const { page } = await searchParams
  const offset = pageOffset(page)
  const loadPage = (start: number) => portal<CatalogPage>(`/portal/catalog?limit=${limit}&offset=${start}`, { token })
  let data: CatalogPage | undefined
  let account: CustomerAccount | undefined
  try {
    let catalog = await loadPage(0)
    const publicIds = await publicVariantIds()
    for (let start = 0; ; start += limit) {
      if (start === offset) data = catalog
      const missing = catalog.products.some(product => product.variants.some(variant =>
        variant.unit_amount_kopecks !== null && !publicIds.has(variant.id)))
      if (missing) {
        [data, account] = await Promise.all([data ?? loadPage(offset), portal<CustomerAccount>("/portal/me", { token })])
        break
      }
      if (start + limit >= catalog.count) break
      catalog = await loadPage(start + limit)
    }
  } catch (error) {
    if (error instanceof PortalError && [401, 403].includes(error.status)) redirect("/products")
    throw error
  }
  if (!data || !account) redirect("/products")
  const draftKeys = orderDraftKeys(account.member_id, token)
  return <>
    <div className="flex flex-wrap gap-5">
      <Link href="/products" prefetch={false}>Витрина</Link>
      <Link href="/account" prefetch={false}>Кабинет компании</Link>
      <Link href="/orders" prefetch={false}>Мои заявки</Link>
    </div>
    <h1 className="mt-4">Каталог</h1>
    <OrderDraft key={draftKeys.storageKey} {...draftKeys}>
      {data.products.length === 0 && <p>{offset ? "На этой странице товаров нет." : "В каталоге пока нет опубликованных товаров."}</p>}
      <ul className="grid gap-5 md:grid-cols-2">
        {data.products.map(product => {
          const thumbnail = photoUrl(product.thumbnail)
          return <li key={product.id} className="panel">
            <article>
              {thumbnail && <div className="relative mb-5 aspect-[4/3] overflow-hidden rounded-md bg-[#eaece2]">
                <Image src={thumbnail} alt="" fill sizes="(min-width: 768px) 50vw, 100vw" unoptimized className="object-contain" />
              </div>}
              <h2>{product.title}</h2>
              {product.description && <p className="mb-4 whitespace-pre-line">{product.description}</p>}
              <ul className="divide-y divide-[#cbd0c2]">
                {product.variants.map(variant => <li key={variant.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3">
                  <span>{variant.title}{variant.sku && <span className="ml-2 text-sm text-[#4c5c50]">{variant.sku}</span>}</span>
                  <span className="font-semibold">{variant.unit_amount_kopecks === null
                    ? "Недоступно для заказа" : rub(variant.unit_amount_kopecks)}</span>
                  {variant.unit_amount_kopecks !== null && <AddLine line={{
                    variant_id: variant.id, product_title: product.title, variant_title: variant.title,
                    unit_amount_kopecks: variant.unit_amount_kopecks, quantity: 1,
                  }} />}
                </li>)}
              </ul>
            </article>
          </li>
        })}
      </ul>
      <Pagination path="/catalog" count={data.count} offset={offset} label="Страницы каталога" />
    </OrderDraft>
  </>
}
