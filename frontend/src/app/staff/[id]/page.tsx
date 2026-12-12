import { LiveChat } from "../../chat/live"
import { notFound, redirect } from "next/navigation"
import { portal, PortalError, session } from "../../../lib/portal"
import type { Company, Member } from "../../../lib/portal"
import { staffDirectory } from "../../../lib/staff"
import { CompanyControls } from "./controls"

const dates = (from: string, until: string) => `${from.slice(0, 10).split("-").reverse().join(".")}, ${from.slice(11, 16)}–${until.slice(11, 16)} МСК`
const statuses = { pending: "Ожидает решения", approved: "Одобрена", rejected: "Отклонена" }

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^pco_[a-z0-9]+$/i.test(id)) notFound()
  const token = await session("user")
  if (!token) redirect("/staff/login")
  const path = `/admin/portal/companies/${id}`
  try {
    const [{ company }, { members }, staff] = await Promise.all([
      portal<{ company: Company }>(path, { token }),
      portal<{ members: Member[] }>(path + "/members", { token }),
      staffDirectory(token, true),
    ])
    const fields = [
      ["ИНН", company.inn ?? "Не указан"], ["Контакт", company.full_name], ["Должность", company.position], ["Регион", company.company_location],
      ["Телефон", company.phone], ["Email", company.email], ["Звонок", dates(company.callback_moscow_from, company.callback_moscow_until)],
    ]
    return <>
      <div className="flex flex-wrap gap-5">
        <a href="/staff?view=companies">Все компании</a>
        {staff === null && company.status === "approved" && <a href={`/staff/${company.id}/documents`}>Документы</a>}
      {staff === null && company.status === "approved" &&
          <a href={`/staff/${company.id}/chat`}>Переписка компании<LiveChat badge company={company.id} /></a>}
      </div>
      <p className="mt-5 font-semibold">{statuses[company.status]}</p>
      <h1>{company.company_name}</h1>
      <dl className="panel mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <CompanyControls company={company} members={members} />
    </>
  } catch (error) {
    if (error instanceof PortalError) {
      if ([401, 403].includes(error.status)) redirect("/staff/login")
      if (error.status === 404) notFound()
    }
    throw error
  }
}
