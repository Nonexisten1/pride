import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { portal, PortalError, session } from "../../../../lib/portal"
import type { Company } from "../../../../lib/portal"
import { moscowDate } from "../../../../lib/orders"
import type { Order, OrderMessage } from "../../../../lib/orders"
import { OrderDetails } from "../../../orders/details"
import { OrderControls, ProposalEditor } from "./controls"

export default async function StaffOrder({ params }: { params: Promise<{ id: string }> }) {
  const token = await session("user")
  if (!token) redirect("/staff/login")
  const { id } = await params
  if (!/^por_[a-z0-9]+$/i.test(id)) notFound()
  const path = `/admin/portal/orders/${id}`

  let order: Order
  let messages: OrderMessage[]
  let company: Company
  let canManage: boolean
  try {
    const [{ order: current }, history, { user }] = await Promise.all([
      portal<{ order: Order }>(path, { token }),
      portal<{ messages: OrderMessage[] }>(path + "/messages", { token }),
      portal<{ user: { id: string } }>("/admin/users/me", { token }),
    ])
    order = current
    messages = history.messages
    const companyDetails = await portal<{ company: Company }>(`/admin/portal/companies/${order.company_id}`, { token })
    company = companyDetails.company
    canManage = false
    if (company.status === "approved" && company.manager_id === user.id) {
      try {
        await portal("/admin/portal/staff", { token })
      } catch (error) {
        if (!(error instanceof PortalError) || error.status !== 403) throw error
        canManage = true
      }
    }
  } catch (error) {
    if (error instanceof PortalError) {
      if (error.status === 401) redirect("/staff/login")
      if ([403, 404].includes(error.status)) notFound()
    }
    throw error
  }

  const operations: { key: string; label: string }[] = []
  if (canManage) {
    if (order.status === "submitted" && order.proposal?.status !== "pending") {
      operations.push({ key: "confirm", label: "Подтвердить заявку" })
    }
    if (order.status === "confirmed") operations.push({ key: "pay", label: "Отметить получение оплаты" })
    if (order.status === "paid") operations.push({ key: "ship", label: "Отметить отправку заказа" })
    if (order.status !== "submitted" && !order.documents_sent_at) {
      operations.push({ key: "documents-sent", label: "Отметить отправку документов" })
    }
  }

  return <>
    <div className="flex flex-wrap gap-5">
      <Link href="/staff/orders" prefetch={false}>Все заказы покупателей</Link>
      {canManage && <Link href={`/staff/${company.id}/chat?order_id=${order.id}`} prefetch={false}>Переписка по заявке</Link>}
    </div>
    <h1 className="mt-4">Заявка на заказ</h1>
    <p><Link href={`/staff/${company.id}`} prefetch={false}>{company.company_name}</Link></p>
    <p className="mb-5 break-all">{order.id} · <time dateTime={order.created_at}>{moscowDate(order.created_at)}</time></p>
    {canManage && order.status === "submitted" && !order.proposal && <div className="mb-5">
      <ProposalEditor id={order.id} original={order.items} />
    </div>}
    <OrderDetails order={order} messages={messages} />
    {canManage && operations.length > 0 && <section className="panel mt-5">
      {order.status === "submitted" && <p>Проверьте наличие позиций перед подтверждением.</p>}
      {order.status !== "submitted" && !order.documents_sent_at && <p>Отметьте документы после отправки с рабочей почты.</p>}
      <OrderControls id={order.id} operations={operations} />
    </section>}
  </>
}

