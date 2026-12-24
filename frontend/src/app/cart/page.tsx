import Link from "next/link"
import { redirect } from "next/navigation"
import { orderDraftKeys } from "../../lib/order-draft-key"
import { portal, PortalError, session, type CustomerAccount } from "../../lib/portal"
import { OrderDraft } from "../catalog/draft"
import { SavedProducts } from "./saved-products"
import { limit, pageOffset } from "../pagination"

import "./cart.css"

type Search = { tab?: string | string[]; page?: string | string[] }

export default async function Cart({ searchParams }: { searchParams: Promise<Search> }) {
  const token = await session("customer")
  if (!token) redirect("/login")
  const { tab, page } = await searchParams
  let account: CustomerAccount
  try {
    account = await portal<CustomerAccount>("/portal/me", { token })
  } catch (error) {
    if (error instanceof PortalError && [401, 403].includes(error.status)) redirect("/login")
    throw error
  }
  if (tab === "history") {
    const offset = pageOffset(page)
    redirect(offset ? `/orders?page=${offset / limit + 1}` : "/orders")
  }
  const draftKeys = orderDraftKeys(account.member_id, token)
  const saved = tab === "favorites"
  return <div className="buyer-cart">
    <h1>{saved ? "Избранное" : "Корзина"}</h1>
    <nav aria-label="Разделы корзины">
      <Link href="/cart" aria-current={!saved ? "page" : undefined}>Корзина</Link>
      <Link href="/cart?tab=favorites" aria-current={saved ? "page" : undefined}>Избранное</Link>
    </nav>
    <OrderDraft key={draftKeys.storageKey} {...draftKeys} summaryAfterProducts={saved}>
      {saved && await SavedProducts({ token, offset: pageOffset(page) })}
    </OrderDraft>
  </div>
}
