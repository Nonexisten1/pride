import Link from "next/link"
import { redirect } from "next/navigation"
import { orderDraftKeys } from "../../lib/order-draft-key"
import type { Order } from "../../lib/orders"
import { portal, PortalError, session, type CustomerAccount } from "../../lib/portal"
import { OrderDraft } from "../catalog/draft"
import { OrderList } from "../orders/order-list"
import { limit, pageOffset, Pagination } from "../pagination"

const historyPath = "/cart?tab=history"

type Search = { tab?: string | string[]; page?: string | string[] }

export default async function Cart({ searchParams }: { searchParams: Promise<Search> }) {
  const token = await session("customer")
  if (!token) redirect("/login")
  const { tab, page } = await searchParams
  const history = tab === "history"
  const offset = pageOffset(page)
  let content
  try {
    const account = await portal<CustomerAccount>("/portal/me", { token })
    if (history) {
      const { orders, count } = await portal<{ orders: Order[]; count: number }>(`/portal/orders?limit=${limit}&offset=${offset}`, { token })
      content = <>
        <h2>Заявки компании</h2>
        {orders.length ? <OrderList orders={orders} />
          : <p>{offset ? "На этой странице заявок нет." : "У компании пока нет заявок."}</p>}
        <Pagination path={historyPath} count={count} offset={offset} label="Страницы заявок" />
      </>
    } else {
      const draftKeys = orderDraftKeys(account.member_id, token)
      content = <OrderDraft key={draftKeys.storageKey} {...draftKeys}>{null}</OrderDraft>
    }
  } catch (error) {
    if (error instanceof PortalError && [401, 403].includes(error.status)) redirect("/login")
    throw error
  }
  return <>
    <div className="flex flex-wrap gap-5">
      <Link href="/account" prefetch={false}>Кабинет компании</Link>
      <Link href="/products" prefetch={false}>Каталог товаров</Link>
    </div>
    <h1 className="mt-4">Корзина</h1>
    <nav aria-label="Разделы корзины" className="mb-6 flex flex-wrap gap-x-6 border-b border-[#cbd0c2]">
      <Link href="/cart" prefetch={false} aria-current={history ? undefined : "page"}
        className="border-b-2 border-transparent py-2 no-underline aria-[current=page]:border-[#153d2d] aria-[current=page]:font-semibold">Корзина</Link>
      <Link href={historyPath} prefetch={false} aria-current={history ? "page" : undefined}
        className="border-b-2 border-transparent py-2 no-underline aria-[current=page]:border-[#153d2d] aria-[current=page]:font-semibold">История заказов</Link>
    </nav>
    {content}
  </>
}
