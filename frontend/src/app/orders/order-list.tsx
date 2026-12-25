import Link from "next/link"
import { rub, type Order } from "../../lib/orders"
import { OrderProducts } from "./order-products"
import "./order-list.css"

const date = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow" })

export function OrderList({ orders }: { orders: Order[] }) {
  return <ul className="buyer-orders">
    {orders.map(order => <li key={order.id}>
      <div className="order-summary">
        <p>Заказ</p>
        <Link className="order-value" href={`/orders/${order.id}`} prefetch={false}>Детали заказа</Link>
        <p>Оплата</p>
        <p className="order-value">{rub(order.effective_total_kopecks)}</p>
        <time dateTime={order.created_at}>{date.format(new Date(order.created_at))}</time>
        <p>{order.status_label}</p>
        {order.proposal?.status === "pending" && <p>Ожидает решения по предложению</p>}
        <Link href={`/documents?order_id=${order.id}`} prefetch={false}>Документы заявки</Link>
        <Link className="order-chat" href={`/chat?order_id=${order.id}`} prefetch={false}>Переписка по заказу</Link>
      </div>
      <OrderProducts items={order.effective_items} />
    </li>)}
  </ul>
}
