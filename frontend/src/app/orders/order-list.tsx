import Link from "next/link"
import { moscowDate, rub, type Order } from "../../lib/orders"

export function OrderList({ orders }: { orders: Order[] }) {
  return <ul className="panel divide-y divide-[#cbd0c2]">
    {orders.map(order => <li key={order.id} className="grid gap-2 py-4 sm:grid-cols-[1.5fr_1fr_auto] sm:items-center">
      <div>
        <Link href={`/orders/${order.id}`} prefetch={false} className="font-bold">Заявка {order.id}</Link>
        <p><time dateTime={order.created_at}>{moscowDate(order.created_at)}</time></p>
      </div>
      <div>
        <p>{order.status_label}</p>
        {order.proposal?.status === "pending" && <p className="font-semibold">Ожидает решения по предложению</p>}
      </div>
      <p className="font-semibold">{rub(order.effective_total_kopecks)}</p>
    </li>)}
  </ul>
}
