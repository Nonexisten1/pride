import Link from "next/link"
import { redirect } from "next/navigation"
import { portal, PortalError, session } from "../../lib/portal"
import type { Order } from "../../lib/orders"
import { limit, pageOffset, Pagination } from "../pagination"
import { OrderList } from "./order-list"

export default async function Orders({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const token = await session("customer")
  if (!token) redirect("/login")
  const offset = pageOffset((await searchParams).page)
  let data: { orders: Order[]; count: number }
  try {
    data = await portal(`/portal/orders?limit=${limit}&offset=${offset}`, { token })
  } catch (error) {
    if (error instanceof PortalError && [401, 403].includes(error.status)) redirect("/login")
    throw error
  }
  return <>
    <div className="flex flex-wrap gap-5">
      <Link href="/account" prefetch={false}>Кабинет компании</Link>
      <Link href="/products" prefetch={false}>Каталог товаров</Link>
      <Link href="/cart" prefetch={false}>Корзина</Link>
    </div>
    <h1 className="mt-4">Заявки компании</h1>
    {!data.orders.length && <p>{offset ? "На этой странице заявок нет." : "У компании пока нет заявок."}</p>}
    {data.orders.length > 0 && <OrderList orders={data.orders} />}
    <Pagination path="/orders" offset={offset} count={data.count} label="Страницы заявок" />
  </>
}
