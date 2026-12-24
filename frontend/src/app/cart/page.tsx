import { redirect } from "next/navigation"
import { orderDraftKeys } from "../../lib/order-draft-key"
import { portal, PortalError, session, type CustomerAccount } from "../../lib/portal"
import { OrderDraft } from "../catalog/draft"
import { limit, pageOffset } from "../pagination"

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
  return <>
    <h1>Корзина</h1>
    <OrderDraft key={draftKeys.storageKey} {...draftKeys}>{null}</OrderDraft>
  </>
}
