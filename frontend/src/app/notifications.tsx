import { redirect } from "next/navigation"
import { portal, PortalError, session } from "../lib/portal"

const common = {
  chat: "Сводки общей переписки", order_chat: "Сводки по заказам",
  submitted: "Новые заявки на заказ", accepted: "Принятие предложения", rejected: "Отклонение предложения",
}
const buyer = {
  ...common, proposal: "Дополнительное предложение", confirmed: "Подтверждение заказа",
  paid: "Получение оплаты", shipped: "Отгрузка заказа", documents_sent: "Отметка об отправке документов",
}
const manager = { application: "Заявки на сотрудничество", ...common }
type Settings = { all_orders: boolean; muted: string[] }

export async function Notifications({ staff, saved }: { staff: boolean; saved?: string }) {
  const role = staff ? "user" : "customer"
  const home = staff ? "/staff" : "/account"
  const login = staff ? "/staff/login" : "/login"
  const endpoint = staff ? "/admin/portal/notifications" : "/portal/notifications"
  const events = staff ? manager : buyer
  const token = await session(role)
  if (!token) redirect(login)
  let settings: Settings
  try {
    settings = await portal<Settings>(endpoint, { token })
  } catch (error) {
    if (error instanceof PortalError && error.status === 401) redirect(login)
    if (error instanceof PortalError && error.status === 403) redirect(home)
    throw error
  }

  async function save(form: FormData) {
    "use server"
    const current = await session(role)
    if (!current) redirect(login)
    const body = { all_orders: !staff && form.get("scope") === "all",
      muted: Object.keys(events).filter(event => !form.has(event)) }
    try {
      await portal(endpoint, { token: current, body })
    } catch {
      redirect(`${home}/notifications?saved=no`)
    }
    redirect(`${home}/notifications?saved=yes`)
  }

  return <>
    <a href={home}>Вернуться в кабинет</a>
    <h1>Уведомления по почте</h1>
    <p className="mb-5">Настройки действуют только для вас. История переписки остаётся общей.</p>
    <form action={save} className="panel grid max-w-xl gap-5">
      {!staff && <label>По каким заказам получать письма
        <select name="scope" defaultValue={settings.all_orders ? "all" : "mine"}>
          <option value="mine">Только мои заказы</option>
          <option value="all">Все заказы компании</option>
        </select>
      </label>}
      <fieldset className="grid gap-3">
        <legend className="mb-3 font-semibold">События</legend>
        {Object.entries(events).map(([event, title]) => <label key={event}>
          <input type="checkbox" name={event} defaultChecked={!settings.muted.includes(event)} /> {title}
        </label>)}
      </fieldset>
      <p>Письма о безопасности аккаунта приходят независимо от этих настроек.</p>
      <button type="submit">Сохранить</button>
      {saved === "yes" && <p role="status">Настройки сохранены.</p>}
      {saved === "no" && <p role="alert">Не удалось сохранить настройки. Попробуйте ещё раз.</p>}
    </form>
  </>
}
