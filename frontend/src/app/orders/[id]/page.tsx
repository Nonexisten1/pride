import { LiveChat } from "../../chat/live"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { portal, PortalError, session } from "../../../lib/portal"
import { moscowDate } from "../../../lib/orders"
import type { Order, OrderMessage } from "../../../lib/orders"
import { OrderDetails } from "../details"
import { ProposalForm } from "./proposal-form"

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const token = await session("customer")
  if (!token) redirect("/login")
  const { id } = await params
  if (!/^por_[a-z0-9]+$/i.test(id)) notFound()
  let order: Order
  let messages: OrderMessage[]
  try {
    const [details, history] = await Promise.all([
      portal<{ order: Order }>(`/portal/orders/${id}`, { token }),
      portal<{ messages: OrderMessage[] }>(`/portal/orders/${id}/messages`, { token }),
    ])
    order = details.order
    messages = history.messages
  } catch (error) {
    if (error instanceof PortalError) {
      if ([401, 403].includes(error.status)) redirect("/login")
      if (error.status === 404) notFound()
    }
    throw error
  }

  return <>
    <div className="flex flex-wrap gap-5">
      <Link href="/orders" prefetch={false}>Все заявки</Link>
      <Link href={`/documents?order_id=${id}`} prefetch={false}>Документы заявки</Link>
      <Link href={`/chat?order_id=${id}`} prefetch={false}>Переписка по заявке<LiveChat /></Link>
    </div>
    <h1 className="mt-4">Заявка</h1>
    <p className="mb-5 break-all">{order.id} · <time dateTime={order.created_at}>{moscowDate(order.created_at)}</time></p>
    <OrderDetails order={order} messages={messages}
      proposalControls={order.proposal?.status === "pending" ? <ProposalForm id={order.id} /> : undefined} />
  </>
}
