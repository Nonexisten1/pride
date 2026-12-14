import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { chatCompanyId, chatOrderId } from "../../lib/chat"
import { documentApi } from "../../lib/documents"
import { portal, session } from "../../lib/portal"
import { DocumentForm } from "./editor"

type History = { actor_id: string; created_at: string; version: number }
type DocumentRow = { id: string; category: string; order_id: string | null; number: string | null; comment: string | null;
  document_date: string | null; version: number; cancelled: boolean; versions: { version: number; filename: string }[];
  changes?: (History & {action: string})[]; deliveries?: (History & {owner_id: string; method: string; status: string | null})[] }
type Page = { categories: string[]; documents: DocumentRow[]; has_more: boolean;
  recipients?: { owner_id: string; email: string }[]; authors?: Record<string, string> }
export type Query = Record<string, string | undefined>
const labels: Record<string,string> = { create: "Добавлен", edit: "Изменено описание", replace: "Заменён файл", cancel: "Аннулирован",
  manual: "Отправлено вручную", chat: "Копия из чата", sent: "Отправлено", pending: "Ожидает отправки", failed: "Ошибка",
  sending: "Отправляется", cancelled: "Отменено", unknown: "Результат неизвестен" }

export async function Documents({ company, query }: { company?: string; query: Query }) {
  if (company && !chatCompanyId.test(company)) notFound()
  const token = await session(company ? "user" : "customer")
  if (!token) redirect(company ? "/staff/login" : "/login")
  const order = query.order_id
  if (order && !chatOrderId.test(order)) notFound()
  const path = company ? `/staff/${company}/documents` : "/documents"
  const params = new URLSearchParams()
  for (const key of ["order_id", "date", "category"]) if (query[key]) params.set(key, query[key])
  const offset = Number(query.offset ?? 0)
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) notFound()
  const page = await portal<Page>(`${documentApi(company)}?${params}&offset=${offset}`, { token })
  const editor = company && { company, categories: page.categories, recipients: page.recipients ?? [] }
  const source = query.message_id ? { message_id: query.message_id, attachment_index: Number(query.index) } : undefined
  const by = (row: History) => `v${row.version} · ${page.authors?.[row.actor_id] ?? row.actor_id} · ${new Date(row.created_at).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })}`
  return <section className="mx-auto grid max-w-4xl gap-5 p-5">
    <Link href={company ? `/staff/${company}` : "/account"}>К компании</Link>
    <h1 className="text-3xl font-semibold">Документы {order && "заявки"}</h1>
    <form action={path} className="flex flex-wrap items-end gap-3">
      <label>Заявка <input name="order_id" placeholder="Номер заявки" defaultValue={order} /></label>
      <label>Дата <input type="date" name="date" defaultValue={query.date} /></label>
      <label>Категория <select name="category" defaultValue={query.category}><option value="">Все</option>
        {page.categories.map(name => <option key={name}>{name}</option>)}</select></label>
      <button type="submit">Показать</button><Link href={path}>Сбросить</Link>
    </form>
    {editor && <details {...(source && { open: true })}><summary>Добавить документ</summary>
      <DocumentForm key={query.message_id ?? "new"} editor={editor} action="create" order={order || undefined} source={source} filename={query.filename} />
    </details>}
    {!page.documents.length && <p>Документов пока нет.</p>}
    {page.documents.map(doc => <article key={doc.id} className="grid gap-2 rounded-xl border p-5">
      <h2 className="text-xl font-semibold">{doc.category} {doc.number} {doc.document_date?.slice(0,10)} {doc.cancelled && "· Аннулирован"}</h2>
      {doc.order_id && <Link href={`${company ? "/staff" : ""}/orders/${doc.order_id}`}>Заявка {doc.order_id}</Link>}
      {doc.comment && <p>{doc.comment}</p>}
      {doc.versions.map(v => <p key={v.version}>Версия {v.version} · {company || (!doc.cancelled && v.version === doc.version) ?
        <a href={`/documents/download?${new URLSearchParams({ id: doc.id, version: String(v.version), ...(company && { company_id: company }) })}`}>Скачать {v.filename}</a> : `${v.filename} · неактуальна`}</p>)}
      {editor && <>
        {!doc.cancelled && <details><summary>Редактировать и отправить</summary>
          {(["edit", "replace", "resend", "cancel"] as const).map(action => <DocumentForm editor={editor} key={action} action={action} doc={doc} />)}
        </details>}
        <details><summary>История изменений</summary>{doc.changes?.map((row,i) => <p key={i}>{labels[row.action]} · {by(row)}</p>)}</details>
        <details><summary>История отправок</summary>{doc.deliveries?.map((row,i) => <p key={i}>
          {editor.recipients.find(r => r.owner_id === row.owner_id)?.email ?? row.owner_id} · {labels[row.status ?? row.method] ?? row.status} · {by(row)}</p>)}</details>
      </>}
    </article>)}
    {offset > 0 && <Link href={`${path}?${params}&offset=${Math.max(0,offset-50)}`}>Назад</Link>}
    {page.has_more && <Link href={`${path}?${params}&offset=${offset+50}`}>Далее</Link>}
  </section>
}
