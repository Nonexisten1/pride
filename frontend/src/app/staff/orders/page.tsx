import Link from "next/link"
import { redirect } from "next/navigation"
import { portal, PortalError, session } from "../../../lib/portal"
import { moscowDate, rub } from "../../../lib/orders"
import type { Order } from "../../../lib/orders"
import { limit, pageOffset, Pagination } from "../../pagination"

export default async function StaffOrders({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const token = await session("user")
  if (!token) redirect("/staff/login")
  const offset = pageOffset((await searchParams).page)
  let data: { orders: Order[]; count: number }
  try {
    data = await portal(`/admin/portal/orders?limit=${limit}&offset=${offset}`, { token })
  } catch (error) {
    if (error instanceof PortalError && [401, 403].includes(error.status)) redirect("/staff/login")
    throw error
  }

  return <>
    <Link href="/staff" prefetch={false}>Заявки компаний</Link>
    <h1 className="mt-4">Заказы покупателей</h1>
    {data.orders.length ? <ul className="panel divide-y divide-[#cbd0c2]">
      {data.orders.map(order => <li key={order.id} className="grid gap-2 py-4 sm:grid-cols-[1.5fr_1fr_auto] sm:items-center">
        <div>
          <Link href={`/staff/orders/${order.id}`} prefetch={false} className="font-bold">Заявка {order.id}</Link>
          <p><time dateTime={order.created_at}>{moscowDate(order.created_at)}</time></p>
        </div>
        <div>
          <p>{order.status_label}</p>
          {order.proposal?.status === "pending" && <p>Ожидает решения покупателя</p>}
        </div>
        <p className="font-semibold">{rub(order.effective_total_kopecks)}</p>
      </li>)}
    </ul> : <p>На этой странице нет заявок на заказ.</p>}
    <Pagination path="/staff/orders" count={data.count} offset={offset} label="Страницы заказов" />
  </>
}
