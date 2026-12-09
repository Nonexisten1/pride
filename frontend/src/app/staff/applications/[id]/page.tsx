import { notFound, redirect } from "next/navigation"
import { portal, PortalError, session, type Company } from "../../../../lib/portal"
import { ReviewForm } from "./review-form"

export type Application = Company & { reviewed?: Pick<Company, "inn" | "full_name" | "phone" | "position" | "company_location"> | null }

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^pca_[a-z0-9]+$/i.test(id)) notFound()
  const token = await session("user")
  if (!token) redirect("/staff/login")
  try {
    const { application, company } = await portal<{ application: Application; company: { id: string; company_name: string } | null }>(`/admin/portal/applications/${id}`, { token })
    const clock = (value: string) => `${value.slice(0, 10).split("-").reverse().join(".")} ${value.slice(11, 16)}`
    const fields = [
      ["ИНН", application.inn ?? "Не указан"], ["Название", application.company_name],
      ["Город или регион", application.company_location], ["Контакт", application.full_name],
      ["Телефон", application.phone], ["Должность", application.position], ["Email", application.email],
      ["Звонок", `${clock(application.callback_moscow_from)} – ${clock(application.callback_moscow_until)} МСК`],
    ]
    return <>
      <a href="/staff">Все заявки</a>
      <h1 className="mt-4">{application.company_name}</h1>
      <p className="mb-4 font-semibold">{{ pending: "Ожидает решения", approved: "Одобрена", rejected: "Отклонена" }[application.status]}</p>
      <section className="panel mb-5">
        <h2>Исходная анкета</h2>
        <dl className="grid gap-3 sm:grid-cols-2">{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </section>
      {application.reviewed && <p className="mb-4">Проверенные данные: {application.reviewed.full_name}, {application.reviewed.phone}, {application.reviewed.position}, {application.reviewed.company_location}, ИНН {application.reviewed.inn}.</p>}
      {company && <p className="mb-4">Компания: <a href={`/staff/${company.id}`}>{company.company_name}</a></p>}
      <ReviewForm key={application.status} application={application} companyName={company?.company_name} />
    </>
  } catch (error) {
    if (error instanceof PortalError) {
      if ([401, 403].includes(error.status)) redirect("/staff/login")
      if (error.status === 404) notFound()
    }
    throw error
  }
}
