import Link from "next/link"
import { redirect } from "next/navigation"
import { portal, PortalError, session } from "../../lib/portal"
import type { Order } from "../../lib/orders"
import { limit, pageOffset, Pagination } from "../pagination"
import { OrderList } from "./order-list"

export default async function Orders({ searchParams }: { searchParams: Promise<{ page?: string | string[]; tab?: string | string[] }> }) {
  const token = await session("customer")
  if (!token) redirect("/login")
  const { page, tab } = await searchParams
  const offset = pageOffset(page)
  const archive = tab === "archive"
  const view = archive ? "archive" : "active"
  const empty = archive ? "Архив пока пуст." : "У компании пока нет заявок."
  let data: { orders: Order[]; count: number }
  try {
    data = await portal(`/portal/orders?view=${view}&limit=${limit}&offset=${offset}`, { token })
  } catch (error) {
    if (error instanceof PortalError && [401, 403].includes(error.status)) redirect("/login")
    throw error
  }
  return <>
    <h1>Мои заказы</h1>
    <nav className="order-tabs" aria-label="Разделы заказов">
      <Link href="/orders" aria-current={!archive ? "page" : undefined} prefetch={false}>Активные</Link>
      <Link href="/orders?tab=archive" aria-current={archive ? "page" : undefined} prefetch={false}>Архив</Link>
    </nav>
    {!data.orders.length && <p>{offset ? "На этой странице заявок нет." : empty}</p>}
    {data.orders.length > 0 && <OrderList orders={data.orders} />}
    <Pagination path={archive ? "/orders?tab=archive" : "/orders"} offset={offset} count={data.count} label="Страницы заявок" />
  </>
}
