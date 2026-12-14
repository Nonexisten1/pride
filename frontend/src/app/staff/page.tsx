import { redirect } from "next/navigation"
import { portal, PortalError, session } from "../../lib/portal"
import type { Company } from "../../lib/portal"
import { staffDirectory } from "../../lib/staff"
import { logout } from "../actions"

const statuses = { pending: "Ожидает решения", approved: "Одобрена", rejected: "Отклонена" }
const limit = 30

export default async function Staff({ searchParams }: { searchParams: Promise<{ page?: string; email?: string; view?: string }> }) {
  const token = await session("user")
  if (!token) redirect("/staff/login")
  const query = await searchParams
  const companiesView = query.view === "companies"
  const section = companiesView ? "companies" : "applications"
  const page = Math.min(3334, Math.max(1, Number.parseInt(query.page ?? "", 10) || 1))
  const email = typeof query.email === "string" ? query.email.trim() : ""
  const params = new URLSearchParams({ limit: String(limit), offset: String((page - 1) * limit) })
  if (email) params.set("email", email)
  let result: { rows: Company[]; count: number }
  let invalid = false
  let administrator = false
  try {
    const [companies, staff] = await Promise.all([
      portal<{ companies?: Company[]; applications?: Company[]; count: number }>(`/admin/portal/${section}?${params}`, { token }),
      staffDirectory(token, true),
    ])
    result = { rows: companies.companies ?? companies.applications ?? [], count: companies.count }
    administrator = staff !== null
  } catch (error) {
    if (!(error instanceof PortalError)) throw error
    if ([401, 403].includes(error.status)) redirect("/staff/login")
    if (error.status !== 400) throw error
    invalid = true
    result = { rows: [], count: 0 }
  }
  const pageHref = (number: number) => `/staff?${new URLSearchParams({ page: String(number), ...(companiesView ? { view: "companies" } : {}), ...(email ? { email } : {}) })}`
  return <>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <h1>{companiesView ? "Реестр компаний" : "Заявки компаний"}</h1>
      <form action={logout.bind(null, "user")}><button type="submit" className="secondary">Выйти</button></form>
    </div>
    <nav aria-label="Разделы для сотрудников" className="mb-5 flex flex-wrap gap-5">
      <a href={companiesView ? "/staff" : "/staff?view=companies"}>{companiesView ? "Все заявки" : "Реестр компаний"}</a>
      <a href="/staff/password">Сменить пароль</a>
      {!administrator && <a href="/staff/notifications">Уведомления</a>}
      <a href="/staff/orders">Заказы покупателей</a>
      {administrator && <a href="/staff/team">Сотрудники продавца</a>}
      {administrator && <a href="/staff/mail-log">Журнал отправлений</a>}
    </nav>
    <form action="/staff" className="mb-6 flex flex-wrap items-end gap-3">
      {companiesView && <input type="hidden" name="view" value="companies" />}
      <label className="w-full sm:w-80">Email<input name="email" type="email" defaultValue={email} /></label>
      <button type="submit">Найти</button>
      {email && <a className="py-2" href={companiesView ? "/staff?view=companies" : "/staff"}>Сбросить</a>}
    </form>
    {invalid ? <p role="alert">Проверьте email.</p> : result.rows.length === 0 ? <p>{companiesView ? "На этой странице компаний нет." : "На этой странице заявок нет."}</p> :
      <ul className="panel divide-y divide-[#cbd0c2]">
        {result.rows.map(company => <li key={company.id} className="flex flex-wrap items-baseline justify-between gap-2 py-4">
          <div><a className="font-bold" href={companiesView ? `/staff/${company.id}` : `/staff/applications/${company.id}`}>{company.company_name}</a><p>{company.email}{company.inn ? ` · ИНН ${company.inn}` : ""}</p></div>
          <span>{statuses[company.status]}</span>
        </li>)}
      </ul>}
    <nav aria-label="Страницы заявок" className="mt-6 flex gap-6">
      {page > 1 && <a href={pageHref(page - 1)}>Назад</a>}
      {page * limit < result.count && page < 3334 && <a href={pageHref(page + 1)}>Дальше</a>}
    </nav>
  </>
}
