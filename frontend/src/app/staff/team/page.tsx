import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { PortalError, session } from "../../../lib/portal"
import { staffDirectory, staffEmails } from "../../../lib/staff"
import { GrantForm } from "./grant-form"

export default async function Team() {
  const token = await session("user")
  if (!token) redirect("/staff/login")
  const { staff, emails } = await (async () => {
    try {
      const staff = await staffDirectory(token)
      if (!staff) return { staff, emails: new Map<string, string>() }
      return { staff, emails: await staffEmails(token, staff, true) }
    } catch (error) {
      if (error instanceof PortalError && error.status === 401) redirect("/staff/login")
      throw error
    }
  })()
  if (!staff) notFound()

  return <>
    <Link href="/staff" prefetch={false}>Заявки компаний</Link>
    <h1 className="mt-4">Сотрудники продавца</h1>
    <GrantForm />
    <section className="panel">
      <h2>Портальные роли</h2>
      <ul className="divide-y divide-[#cbd0c2]">
        {staff.map(person => <li key={person.user_id} className="flex flex-wrap justify-between gap-3 py-3">
          <span>{emails.get(person.user_id) ?? person.user_id}</span>
          <span>{person.role === "manager" ? "Менеджер" : "Администратор"}</span>
        </li>)}
      </ul>
    </section>
  </>
}

