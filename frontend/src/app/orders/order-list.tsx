import Link from "next/link"
import { orderNumber, rub, type Order } from "../../lib/orders"
import { OrderProducts } from "./order-products"
import "./order-list.css"

const date = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow" })

export function OrderList({ orders }: { orders: Order[] }) {
  return <ul className="buyer-orders">
    {orders.map(order => <li key={order.id} className={order.received_at ? "received" : undefined}>
      <div className="order-summary">
        <p>Номер заказа</p>
        <Link className="order-value" href={`/orders/${order.id}`} prefetch={false}>{orderNumber(order.order_number)}</Link>
        <p>Оплата</p>
        <p className="order-value">{rub(order.effective_total_kopecks)}</p>
        <p className="order-date">Дата: <time dateTime={order.created_at}>{date.format(new Date(order.created_at))}</time></p>
        <p>Статус: <strong>{order.received_at ? "Получен" : order.status_label}</strong></p>
        {order.proposal?.status === "pending" && <p>Ожидает решения по предложению</p>}
        {!order.received_at && <Link className="order-chat" href={`/chat?order_id=${order.id}`} prefetch={false}>Переписка по заказу</Link>}
      </div>
      <OrderProducts items={order.effective_items} />
    </li>)}
  </ul>
}
