import { notFound } from "next/navigation"
import Link from "next/link"
import localFont from "next/font/local"
import { ViewTransition } from "react"
import { portal, PortalError, session, type CustomerAccount } from "../../../lib/portal"
import { orderDraftKeys } from "../../../lib/order-draft-key"
import type { PublicCatalogPage } from "../../../lib/public-catalog"
import { PrideContacts } from "../../pride-contacts"
import { PrideSite } from "../../pride-site"
import { OrderDraft } from "../../catalog/draft"
import { ProductDetails } from "./product-details"
import { ProductLink } from "../product-navigation"
import "./product-details.css"

const prata = localFont({ src: "../../../../public/pride-catalog/prata.ttf", variable: "--pride-prata" })

type PrivateCatalogPage = {
  products: { id: string; variants: { id: string; unit_amount_kopecks: number | null }[] }[]
}

export default async function ProductPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params
  if (!handle || handle.length > 200) notFound()
  const query = new URLSearchParams({ handle, limit: "1" })
  const [{ products: [product] }, token] = await Promise.all([
    portal<PublicCatalogPage>(`/portal/public-catalog?${query}`),
    session("customer"),
  ])
  if (!product) notFound()

  let prices: Record<string, number | null> | null = null
  let draftKeys: ReturnType<typeof orderDraftKeys> | undefined
  if (token) {
    try {
      const [{ products }, account] = await Promise.all([
        portal<PrivateCatalogPage>(`/portal/catalog?${query}`, { token }),
        portal<CustomerAccount>("/portal/me", { token }),
      ])
      const variants = products.find(item => item.id === product.id)?.variants ?? []
      draftKeys = orderDraftKeys(account.member_id, token)
      prices = Object.fromEntries(variants.map(variant => [variant.id, variant.unit_amount_kopecks]))
    } catch (error) {
      if (!(error instanceof PortalError && [401, 403].includes(error.status))) throw error
    }
  }

  const details = <ViewTransition name="pride-product-panel" key={product.id} default="none"
    enter={{ "pride-product-open": "auto", default: "none" }}
    exit={{ "pride-product-close": "auto", default: "none" }}>
    <ProductDetails product={product} prices={prices} />
  </ViewTransition>

  return <PrideSite catalog product>
    <article className={`pride-wrap pride-product-detail ${prata.variable}`} aria-labelledby="product-name">
      <nav className="pride-product-trail" aria-label="Хлебные крошки">
        <Link href="/">Главная</Link>
        <ProductLink href="/products">Все товары</ProductLink>
      </nav>
      {draftKeys
        ? <OrderDraft key={draftKeys.storageKey} {...draftKeys} summaryAfterProducts>{details}</OrderDraft>
        : details}
    </article>
    <PrideContacts showMinimum={false} />
  </PrideSite>
}
