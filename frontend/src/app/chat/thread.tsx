import { LiveChat } from "../chat/live"
import { History } from "./history"
import { Receipts } from "./receipts"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { chatApi, chatCompanyId, chatOrderId } from "../../lib/chat"
import type { ChatMessage, Recipient } from "../../lib/chat"
import { moscowDate } from "../../lib/orders"
import { portal, PortalError, session } from "../../lib/portal"
import { limit, pageOffset } from "../pagination"
import { ChatComposer, CopyMenu } from "./composer"

const day = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "Europe/Moscow" })
const time = new Intl.DateTimeFormat("ru-RU", { timeStyle: "short", timeZone: "Europe/Moscow" })

export type ChatQuery = { page?: string | string[]; order_id?: string | string[] }
const author = { customer: "Закупщик", manager: "Менеджер", system: "Портал" }

export async function ChatThread({ query, company }: { query: ChatQuery; company?: string }) {
  if (company && !chatCompanyId.test(company)) notFound()
  const login = company ? "/staff/login" : "/login"
  const token = await session(company ? "user" : "customer")
  if (!token) redirect(login)
  const order = query.order_id
  if (order !== undefined && (typeof order !== "string" || !chatOrderId.test(order))) notFound()
  const offset = pageOffset(query.page)
  const path = company ? `/staff/${company}/chat` : "/chat"
  const scope: Record<string, string> = order ? { order_id: order } : {}
  const params = new URLSearchParams({ ...scope, limit: String(limit), offset: String(offset) })
  let feed: { recipients?: Recipient[]; messages: ChatMessage[]; has_more: boolean } | null = null
  try {
    feed = await portal(`${chatApi(company)}?${params}`, { token })
  } catch (error) {
    if (error instanceof PortalError) {
      if (error.status === 401 || error.status === 403 && !company) redirect(login)
      if ([403, 404].includes(error.status)) notFound()
      if (error.status < 500 && error.status !== 429) throw error
    } else if (!(error instanceof TypeError) && !(error instanceof DOMException && error.name === "TimeoutError")) {
      throw error
    }
  }
  const currentPage = offset / limit + 1
  const pageHref = (page: number) => `${path}?${new URLSearchParams({ ...scope, page: String(page) })}`
  const back = order ? `${company ? "/staff" : ""}/orders/${order}` : company ? `/staff/${company}` : "/account"

  const messages = feed?.messages.slice().reverse() ?? []
  const dates = messages.map(message => day.format(new Date(message.created_at)))
  return <>
    {(company || order) && <div className="flex flex-wrap gap-5">
      <Link href={back} prefetch={false}>{order ? "К заявке" : "К компании"}</Link>
      {order && <Link href={path} prefetch={false}>Вся переписка компании</Link>}
    </div>}
    <h1 className={company ? "mt-4" : undefined}>{!company ? "Сообщения" : order ? "Переписка по заявке" : "Переписка компании"}</h1>
    <History key={`${path}:${order ?? ""}:${currentPage}`} latest={feed?.messages[0]?.id}>
      {company && <LiveChat company={company} />}
      <Receipts company={company} revision={feed?.messages.filter(m => m.unread).map(m => m.id).join(",") ?? ""} />
      {!feed ? <p role="status">Переписка временно недоступна.</p> : !feed.messages.length ? <p>На этой странице сообщений нет.</p> : <ol className="divide-y divide-[#cbd0c2]">
        {messages.map((message, i) => <li key={message.id}>
          {!company && dates[i] !== dates[i - 1] && <p className="message-day">{dates[i]}</p>}
          <article data-sender={message.sender_type} data-unread={message.unread ? message.id : undefined} className="py-4">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              {company && <p className="font-semibold">{message.sender_type === "system" ? author.system : message.author_email ?? author[message.sender_type]}</p>}
              <time className="text-sm" dateTime={message.created_at}>{company ? moscowDate(message.created_at) : time.format(new Date(message.created_at))}</time>
              {!order && message.order_id && <Link prefetch={false}
                href={`${path}?${new URLSearchParams({ order_id: message.order_id })}`}>Переписка по заявке</Link>}
            </div>
            {message.text && <p className="mt-2 whitespace-pre-wrap break-words">{message.text}</p>}
            {(message.attachments ?? (message.attachment ? [message.attachment] : [])).map((file, index) => <p key={index} className="mt-2"><a href={`/chat/attachments?${new URLSearchParams({
              message_id: message.id, ...(index > 0 && { index: String(index) }), ...(company && { company_id: company }),
            })}`}>Скачать {file.filename}</a>
            {!company && <span className="message-file">{file.filename.split(".").pop()?.toUpperCase()} · {Math.ceil(file.size / 1024)} КиБ</span>}
            {company && <Link className="ml-4" prefetch={false} href={`/staff/${company}/documents?${new URLSearchParams({
              message_id: message.id, index: String(index), filename: file.filename, ...(message.order_id && { order_id: message.order_id }),
            })}`}>Оформить как документ</Link>}</p>)}
            {company && message.copies && <CopyMenu company={company} message={message} recipients={feed.recipients ?? []} />}
          </article>
        </li>)}
      </ol>}
      {(currentPage > 1 || feed?.has_more) && <nav aria-label="Страницы переписки" className="mt-4 flex flex-wrap gap-4">
        {currentPage > 1 && <Link href={pageHref(currentPage - 1)} prefetch={false}>Более новые</Link>}
        <span>Страница {currentPage}</span>
        {feed?.has_more && offset + limit <= 100000 && <Link href={pageHref(currentPage + 1)} prefetch={false}>Более ранние</Link>}
      </nav>}
    </History>
    {currentPage === 1 ? <ChatComposer recipients={feed?.recipients} key={path + (order ?? "")} company={company} order={order} />
      : <Link href={pageHref(1)} prefetch={false}>К последним сообщениям</Link>}
  </>
}

