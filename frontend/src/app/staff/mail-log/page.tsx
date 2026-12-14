import { notFound, redirect } from "next/navigation"
import { portal, PortalError, session } from "../../../lib/portal"

const statuses: Record<string, string> = {
  pending: "В очереди", processing: "Отправляется", retrying: "Ожидает повтора", sent: "Принято SMTP",
  cancelled: "Отменено", failed: "Ошибка", unknown: "Результат неизвестен",
}
const events: Record<string, string> = {
  invitation: "Приглашение", application: "Заявка на сотрудничество", application_approved: "Заявка одобрена",
  application_rejected: "Заявка отклонена", submitted: "Заказ создан", proposal: "Дополнительное предложение",
  accepted: "Предложение принято", rejected: "Предложение отклонено", confirmed: "Заказ подтверждён",
  paid: "Оплата", shipped: "Отгрузка", documents_sent: "Документы отправлены", password: "Смена пароля",
  disabled: "Отключение доступа", copy: "Копия сообщения", digest: "Сводка", document: "Документ",
}
const reasons: Record<string, string> = {
  not_allowed: "Адрес не входит в список разрешённых получателей",
  smtp_config: "Не настроен SMTP или адрес портала",
  invalid_email: "Некорректный адрес получателя",
  delivery_policy: "Отправка запрещена настройками доставки",
  invitation_inactive: "Приглашение истекло или больше не действует",
  recipient_inactive: "Получатель больше не подходит для этого уведомления",
  document_inactive: "Версия документа или доступ получателя изменились",
  chat_inactive: "Для получателя больше нет доступных сообщений к отправке",
  partial: "SMTP принял только часть писем. Проверьте отправку у провайдера.",
  smtp_rejected: "Отказ SMTP", smtp_temporary: "Временный отказ SMTP", dns: "Ошибка DNS",
  size: "Превышен размер письма", attachment: "Вложение недоступно", uncertain: "Нет подтверждения SMTP",
}
type Attempt = { attempt: number; status: string; reason?: string; started_at: string }
type Entry = { id: string; email: string; event: string; status: string; created_at: string; attempts: Attempt[]; can_retry: boolean }
const time = (date: string) => new Date(date).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })

async function request(path: string, body?: { id: string }) {
  const token = await session("user")
  if (!token) redirect("/staff/login")
  try {
    return await portal<{ entries: Entry[] }>(`/admin/portal/mail-log${path}`, { token, body })
  } catch (error) {
    if (error instanceof PortalError && error.status === 401) redirect("/staff/login")
    if (error instanceof PortalError && error.status === 403) notFound()
    if (error instanceof PortalError && error.status === 409) redirect("/staff/mail-log?result=blocked")
    throw error
  }
}

async function retry(data: FormData) {
  "use server"
  await request("", { id: String(data.get("id")) })
  redirect("/staff/mail-log?result=queued")
}

export default async function MailLog({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams
  const query = new URLSearchParams()
  for (const key of ["status", "event", "email"]) {
    const value = params[key]
    if (typeof value === "string" && value) query.set(key, value)
  }
  const { entries } = await request(`?${query}`)
  return <>
    <a href="/staff">Заявки компаний</a>
    <h1 className="mt-4">Журнал отправлений</h1>
    <p>Последние 100 отправлений · Время московское. Принятие письма сервером SMTP не подтверждает доставку в ящик.</p>
    {params.result === "blocked" && <p role="alert">Повтор недоступен. Проверьте статус письма и состояние очереди.</p>}
    {params.result === "queued" && <p role="status">Письмо поставлено в очередь.</p>}
    <form className="panel flex flex-wrap items-end gap-3">
      <label>Получатель<input name="email" type="email" maxLength={254} defaultValue={query.get("email") ?? ""} /></label>
      {([ ["status", "Статус", statuses], ["event", "Тип", events] ] as const).map(([field, label, options]) =>
        <label key={field}>{label}<select name={field} defaultValue={query.get(field) ?? ""}>
          <option value="">Все</option>
          {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select></label>)}
      <button type="submit">Найти</button><a href="/staff/mail-log">Сбросить</a>
    </form>
    <section className="panel divide-y divide-[#cbd0c2]">
      {!entries.length && <p>Отправлений не найдено.</p>}
      {entries.map(entry => <article key={entry.id} className="py-3">
        <div className="flex flex-wrap justify-between gap-2">
          <strong>{events[entry.event] ?? entry.event}</strong><span>{statuses[entry.status]}</span>
        </div>
        <p className="break-all">{entry.email} · {time(entry.created_at)}</p>
        {entry.status === "cancelled" && !entry.attempts.some(a => a.status === "cancelled") &&
          <p>Причина отмены не записана</p>}
        {entry.attempts.length > 0 && <details><summary>Попытки: {entry.attempts.length}</summary>
          {entry.attempts.map(a => <p key={a.attempt}>№{a.attempt} · {time(a.started_at)} · {statuses[a.status]}
            {a.reason && Object.hasOwn(reasons, a.reason) ? ` · ${reasons[a.reason]}` :
              a.status === "cancelled" && " · Причина отмены не записана"}</p>)}
        </details>}
        {entry.can_retry && <form action={retry}><input type="hidden" name="id" value={entry.id} />
          <button type="submit">Повторить отправку</button></form>}
      </article>)}
    </section>
  </>
}
