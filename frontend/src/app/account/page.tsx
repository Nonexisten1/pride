import Link from "next/link"
import { redirect } from "next/navigation"
import { portal, PortalError, portalUnavailable, session } from "../../lib/portal"
import type { CustomerAccount } from "../../lib/portal"
import type { Order } from "../../lib/orders"
import { OrderList } from "../orders/order-list"

export default async function Account() {
  const token = await session("customer")
  if (!token) redirect("/login")
  let account: CustomerAccount
  let orders: Order[] | null
  try {
    const [profile, recent] = await Promise.all([
      portal<CustomerAccount>("/portal/me?contact=1", { token }),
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
  const { company, email, contact } = account
  return <>
    <h1>{contact?.full_name || "Личная информация"}</h1>
    <div className="buyer-profile">
      <section aria-labelledby="account-company">
        <h2 id="account-company">Основная информация</h2>
        <dl>
          <div><dt>Наименование компании</dt><dd>{company.company_name}</dd></div>
          <div><dt>Город или регион</dt><dd>{company.company_location || "Не указано"}</dd></div>
          <div><dt>ИНН компании</dt><dd>{company.inn || "Не указано"}</dd></div>
          <div><dt>Должность</dt><dd>{contact?.position || "Не указано"}</dd></div>
        </dl>
      </section>
      <section aria-labelledby="account-details">
        <h2 id="account-details">Контакты для связи</h2>
        <dl>
          <div><dt>Email для входа</dt><dd>{email}</dd></div>
          <div><dt>Телефон</dt><dd>{contact?.phone || "Не указано"}</dd></div>
        </dl>
      </section>
      <div className="buyer-password"><Link href="/account/password">Сменить пароль</Link></div>
    </div>
    <Link className="mb-6 inline-block" href="/orders" prefetch={false}>Все заказы</Link>
    <section aria-labelledby="account-orders">
      <h2 id="account-orders">Последние заявки</h2>
      {orders === null ? <p role="status">Последние заявки временно недоступны.</p>
        : orders.length ? <OrderList orders={orders} /> : <p>У компании пока нет заявок.</p>}
    </section>
  </>
}
