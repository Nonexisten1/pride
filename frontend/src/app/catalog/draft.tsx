"use client"

import Link from "next/link"
import { createContext, use, useActionState, useEffect, useState } from "react"
import type { ReactNode } from "react"
import { placeOrder } from "../order-actions"
import { minimumOrderKopecks, rub } from "../../lib/orders"
import type { OrderLine } from "../../lib/orders"
import { Feedback } from "../forms"

type Result = { error?: string; orderId?: string; draftId?: string }

type Draft = { id: string; items: OrderLine[] }
type DraftContext = {
  draft: Draft | null
  ready: boolean
  pending: boolean
  change: (items: OrderLine[]) => void
}
const Context = createContext<DraftContext | null>(null)

export function OrderDraft({ storageKey, children, summaryAfterProducts = false }: {
  storageKey: string
  children: ReactNode
  summaryAfterProducts?: boolean
}) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (typeof parsed?.id === "string" && Array.isArray(parsed.items) && parsed.items.length) setDraft(parsed)
      }
    } catch {
      // Storage can be unavailable in browser privacy mode.
    }
    setReady(true)
  }, [storageKey])

  function save(value: Draft | null) {
    setDraft(value)
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value))
      else sessionStorage.removeItem(storageKey)
    } catch {
      // The current page can still submit its in-memory draft.
    }
  }

  const [result, submit, pending] = useActionState<Result, FormData>(async (state, data) => {
    const outcome = await placeOrder(state, data)
    if (outcome.orderId) save(null)
    return { ...outcome, draftId: draft?.id }
  }, {})

  const items = draft?.items ?? []
  const total = items.reduce((sum, item) => sum + item.unit_amount_kopecks * item.quantity, 0)
  const remaining = Math.max(0, minimumOrderKopecks - total)
  const change = (next: OrderLine[]) => save(next.length ? { id: crypto.randomUUID(), items: next } : null)
  const payload = draft && JSON.stringify({
    request_id: draft.id,
    items: items.map(({ variant_id, quantity }) => ({ variant_id, quantity })),
  })

  return <Context value={{ draft, ready, pending, change }}>
    {summaryAfterProducts && children}
    {(!summaryAfterProducts || draft || result.orderId) && <section id="order-draft" className="panel mb-5 grid gap-3 scroll-mt-4" aria-labelledby="draft-heading">
      <h2 id="draft-heading">Заявка на заказ</h2>
      {result.orderId && !draft && <p role="status">Заявка отправлена. <Link href={`/orders/${result.orderId}`}>Открыть заявку</Link></p>}
      {items.length === 0 && !result.orderId && <p>Добавьте нужные варианты из каталога.</p>}
      {draft && <form action={submit} className="grid gap-4">
        <input type="hidden" name="draft" value={payload ?? ""} />
        <ul className="divide-y divide-[#cbd0c2]">
          {items.map(line => <li key={line.variant_id} className="flex flex-wrap items-end gap-3 py-3">
            <div className="min-w-0 flex-1 basis-48">
              <p className="font-semibold">{line.product_title} · {line.variant_title}</p>
              <p>{rub(line.unit_amount_kopecks)}</p>
            </div>
            <label className="w-24">Кол-во
              <input type="number" min={1} max={10000} step={1} value={line.quantity} disabled={pending}
                aria-label={`Количество: ${line.product_title} · ${line.variant_title}`}
                onChange={event => {
                  const quantity = event.target.valueAsNumber
                  if (Number.isInteger(quantity) && quantity >= 1 && quantity <= 10000) {
                    change(items.map(item => item.variant_id === line.variant_id ? { ...item, quantity } : item))
                  }
                }} />
            </label>
            <button type="button" className="secondary" disabled={pending} onClick={() => change(items.filter(item => item.variant_id !== line.variant_id))}
              aria-label={`Убрать: ${line.product_title} · ${line.variant_title}`}>Убрать</button>
          </li>)}
        </ul>
        <p className="font-semibold">По каталогу {rub(total)}</p>
        {remaining > 0 && <p role="status">До минимальной суммы заявки осталось {rub(remaining)}.</p>}
        <p className="text-sm">Сервер рассчитает цену при отправке заявки. Менеджер проверит наличие и подтвердит заказ.</p>
        <Feedback error={result.draftId === draft.id ? result.error : undefined} />
        <button className="justify-self-start" disabled={pending || remaining > 0}>{pending ? "Отправляем…" : "Отправить заявку"}</button>
      </form>}
    </section>}
    {!summaryAfterProducts && children}
  </Context>
}

export function AddLine({ line, className = "secondary", label = "Добавить" }: {
  line: OrderLine
  className?: string
  label?: string
}) {
  const context = use(Context)
  if (!context) throw new Error("Order draft is missing")
  const { draft, ready, pending, change } = context
  const items = draft?.items ?? []
  const existing = items.find(item => item.variant_id === line.variant_id)
  const limitReached = existing ? existing.quantity >= 10000 : items.length >= 50
  return <button type="button" className={className} disabled={!ready || pending || limitReached}
    aria-label={`${label}: ${line.product_title} · ${line.variant_title}`}
    onClick={() => change(existing
      ? items.map(item => item.variant_id === line.variant_id ? { ...line, quantity: item.quantity + 1 } : item)
      : [...items, line])}>
    {existing ? `В заявке ${existing.quantity} · +1` : label}
  </button>
}

