import Link from "next/link"
import { moscowDate, rub, type Order } from "../../lib/orders"
import "./order-list.css"

export function OrderList({ orders }: { orders: Order[] }) {
  return <ul className="buyer-orders">
    {orders.map(order => <li key={order.id}>
      <div>
        <Link href={`/orders/${order.id}`} prefetch={false}>Заявка {order.id}</Link>
        <p><time dateTime={order.created_at}>{moscowDate(order.created_at)}</time></p>
      </div>
      <div>
        <p>{order.status_label}</p>
        <p>Позиций: {order.effective_items.length}</p>
      </div>
      <strong>{rub(order.effective_total_kopecks)}</strong>
      {order.proposal?.status === "pending" && <p className="notice">Ожидает решения по предложению</p>}
      <div className="buyer-order-actions">
        <Link href={`/chat?order_id=${order.id}`} prefetch={false}>Переписка по заказу</Link>
        <Link href={`/documents?order_id=${order.id}`} prefetch={false}>Документы заявки</Link>
      </div>
    </li>)}
  </ul>
}
