import { LiveChat } from "../chat/live"
import Link from "next/link"
import { redirect } from "next/navigation"
import { portal, PortalError, portalUnavailable, session } from "../../lib/portal"
import type { CustomerAccount } from "../../lib/portal"
import type { Order } from "../../lib/orders"
import { logout } from "../actions"
import { OrderList } from "../orders/order-list"

export default async function Account() {
  const token = await session("customer")
  if (!token) redirect("/login")
  let account: CustomerAccount
  let orders: Order[] | null
  try {
    const [profile, recent] = await Promise.all([
      portal<CustomerAccount>("/portal/me", { token }),
      portal<{ orders: Order[] }>("/portal/orders?limit=5", { token }).catch(error => {
        if (portalUnavailable(error)) return null
        throw error
      }),
    ])
    account = profile
    orders = recent?.orders ?? null
  } catch (error) {
    if (error instanceof PortalError && [401, 403].includes(error.status)) redirect("/login")
    throw error
  }
  const { company, email } = account
  return <>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="buyer-account-title min-w-0 flex-1 basis-64">
        <p className="mb-2 font-semibold">Кабинет компании</p>
        <h1>{company.company_name}</h1>
      </div>
      <form action={logout.bind(null, "customer")}><button className="secondary">Выйти</button></form>
    </div>
    <nav aria-label="Разделы кабинета компании" className="mb-7 flex flex-wrap gap-5">
      <Link href="/products" prefetch={false}>Открыть каталог</Link>
      <Link href="/cart" prefetch={false}>Корзина</Link>
      <Link href="/cart?tab=history" prefetch={false}>История заказов</Link>
      <Link href="/account/password" prefetch={false}>Сменить пароль</Link>
      <Link href="/account/notifications" prefetch={false}>Уведомления</Link>
      <Link href="/documents" prefetch={false}>Документы</Link>
      <Link href="/chat" prefetch={false}>Переписка компании<LiveChat badge /></Link>
    </nav>
    <section className="panel mb-8" aria-labelledby="account-details">
      <h2 id="account-details">Данные аккаунта</h2>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div><dt>Email для входа</dt><dd>{email}</dd></div>
        <div><dt>Компания</dt><dd>{company.company_name}</dd></div>
        <div><dt>Местоположение компании</dt><dd>{company.company_location}</dd></div>
      </dl>
    </section>
    <section aria-labelledby="account-orders">
      <h2 id="account-orders">Последние заявки</h2>
      {orders === null ? <p role="status">Последние заявки временно недоступны.</p>
        : orders.length ? <OrderList orders={orders} /> : <p>У компании пока нет заявок.</p>}
    </section>
  </>
}
