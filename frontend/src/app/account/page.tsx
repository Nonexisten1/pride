import Link from "next/link"
import { redirect } from "next/navigation"
import { portal, PortalError, session } from "../../lib/portal"
import type { Company } from "../../lib/portal"
import { logout } from "../actions"

export default async function Account() {
  const token = await session("customer")
  if (!token) redirect("/login")
  let company: Company
  try {
    company = (await portal<{ company: Company }>("/portal/me", { token })).company
  } catch (error) {
    if (error instanceof PortalError && [401, 403].includes(error.status)) redirect("/login")
    throw error
  }
  return <section>
    <p className="mb-2 font-semibold">Кабинет компании</p>
    <h1>{company.company_name}</h1>
    <div className="flex flex-wrap items-center gap-5">
      <Link href="/catalog" prefetch={false}>Открыть каталог</Link>
      <Link href="/orders" prefetch={false}>Мои заявки</Link>
      <Link href="/chat" prefetch={false}>Переписка компании</Link>
      <form action={logout.bind(null, "customer")}><button className="secondary">Выйти</button></form>
    </div>
  </section>
}
