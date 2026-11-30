import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { portal, PortalError, session } from "../../../lib/portal"
import { staffEmails } from "../../../lib/staff"

type ManagerStatistics = {
  user_id: string
  confirmed_orders: number
  recorded_payments: number
  dispatched_orders: number
  paid_orders_with_proposals: number
  paid_orders_with_accepted_additions: number
  proposal_acceptance_rate: number | null
  accepted_additions_kopecks: string
}

const count = new Intl.NumberFormat("ru-RU")
const percent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 })
const currency = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" })

function formatTotal(kopecks: string) {
  const amount = BigInt(kopecks)
  const cents = String(amount % 100n).padStart(2, "0")
  return currency.formatToParts(amount / 100n).map(part => part.type === "fraction" ? cents : part.value).join("")
}

function currentMoscowMonth() {
  const date = new Intl.DateTimeFormat("en", {
    year: "numeric", month: "2-digit", timeZone: "Europe/Moscow",
  }).formatToParts(new Date())
  const year = Number(date.find(part => part.type === "year")?.value)
  const month = Number(date.find(part => part.type === "month")?.value)
  const start = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-01`
  return { from: start(year, month), to: month === 12 ? start(year + 1, 1) : start(year, month + 1) }
}

export default async function Statistics({ searchParams }: { searchParams: Promise<{
  from?: string | string[]
  to?: string | string[]
}> }) {
  const token = await session("user")
  if (!token) redirect("/staff/login")

  const query = await searchParams
  const dates = query.from === undefined && query.to === undefined ? currentMoscowMonth() : {
    from: typeof query.from === "string" ? query.from : "",
    to: typeof query.to === "string" ? query.to : "",
  }
  let managers: ManagerStatistics[] | null = null
  try {
    const report = await portal<{ managers: ManagerStatistics[] }>(
      `/admin/portal/manager-statistics?${new URLSearchParams(dates)}`, { token },
    )
    managers = report.managers
  } catch (error) {
    if (!(error instanceof PortalError)) throw error
    if (error.status === 401) redirect("/staff/login")
    if (error.status === 403) notFound()
    if (error.status !== 400) throw error
  }

  const emails = managers ? await staffEmails(token, managers) : new Map<string, string>()
  return <>
    <Link href="/staff" prefetch={false}>Заявки компаний</Link>
    <h1 className="mt-4">Статистика менеджеров</h1>
    <form action="/staff/statistics" className="panel mb-6">
      <div className="flex flex-wrap items-end gap-4">
        <label>Начало периода
          <input type="date" name="from" defaultValue={dates.from} required aria-describedby="statistics-period" />
        </label>
        <label>Конец периода
          <input type="date" name="to" defaultValue={dates.to} required aria-describedby="statistics-period" />
        </label>
        <button>Показать отчёт</button>
      </div>
      <p id="statistics-period" className="mt-3 text-sm">
        Начальная дата включается, конечная — исключается. Часовой пояс — Москва.
      </p>
      {managers === null && <p className="notice error mt-3" role="alert">Укажи две даты. Конец периода должен быть позже начала.</p>}
    </form>
    {managers?.length === 0 && <p>За этот период в отчёте нет менеджеров.</p>}
    {managers && managers.length > 0 && <section className="panel">
      <p className="mb-4 text-sm">Доля и сумма учитывают доппредложения только по оплаченным заказам.</p>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Таблица статистики менеджеров">
        <table className="w-full min-w-[52rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#cbd0c2] text-left align-bottom">
              <th scope="col" className="p-3">Менеджер</th>
              <th scope="col" className="p-3 text-right">Подтверждения</th>
              <th scope="col" className="p-3 text-right">Оплаты</th>
              <th scope="col" className="p-3 text-right">Отправки</th>
              <th scope="col" className="p-3 text-right">Доля принятых доппредложений</th>
              <th scope="col" className="p-3 text-right">Сумма доппредложений</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#cbd0c2]">
            {managers.map(manager => <tr key={manager.user_id} className="align-top">
              <th scope="row" className="p-3 text-left">{emails.get(manager.user_id) ?? manager.user_id}</th>
              <td className="p-3 text-right tabular-nums">{count.format(manager.confirmed_orders)}</td>
              <td className="p-3 text-right tabular-nums">{count.format(manager.recorded_payments)}</td>
              <td className="p-3 text-right tabular-nums">{count.format(manager.dispatched_orders)}</td>
              <td className="p-3 text-right tabular-nums">
                {manager.proposal_acceptance_rate === null ? "Нет оплаченных доппредложений" : <>
                  {percent.format(manager.proposal_acceptance_rate)}
                  <span className="block text-[#4c5c50]">
                    {count.format(manager.paid_orders_with_accepted_additions)} из {count.format(manager.paid_orders_with_proposals)}
                  </span>
                </>}
              </td>
              <td className="whitespace-nowrap p-3 text-right tabular-nums">{formatTotal(manager.accepted_additions_kopecks)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </section>}
  </>
}

