import Link from "next/link"
import { redirect } from "next/navigation"
import { portal, PortalError, session } from "../../lib/portal"
import { moscowDate, rub } from "../../lib/orders"
import type { Order } from "../../lib/orders"
import { limit, pageOffset, Pagination } from "../pagination"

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
      <Link href="/catalog" prefetch={false}>Каталог</Link>
    </div>
    <h1 className="mt-4">Заявки компании</h1>
    {!data.orders.length && <p>{offset ? "На этой странице заявок нет." : "У компании пока нет заявок."}</p>}
    {data.orders.length > 0 && <ul className="panel divide-y divide-[#cbd0c2]">
      {data.orders.map(order => <li key={order.id} className="grid gap-2 py-4 sm:grid-cols-[1.5fr_1fr_auto] sm:items-center">
        <div>
          <Link href={`/orders/${order.id}`} prefetch={false} className="font-bold">
            Заявка {order.id}
          </Link>
          <p><time dateTime={order.created_at}>{moscowDate(order.created_at)}</time></p>
        </div>
        <div>
          <p>{order.status_label}</p>
          {order.proposal?.status === "pending" && <p className="font-semibold">Ожидает решения по предложению</p>}
        </div>
        <p className="font-semibold">{rub(order.effective_total_kopecks)}</p>
      </li>)}
    </ul>}
    <Pagination path="/orders" offset={offset} count={data.count} label="Страницы заявок" />
  </>
}
