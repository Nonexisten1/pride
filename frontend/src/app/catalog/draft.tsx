"use client"

import Image from "next/image"
import { photoUrl } from "../../lib/photo-url"
import Link from "next/link"
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react"
import { cartAction, type Cart, type CartCommand } from "../cart/actions"
import { minimumOrderKopecks, rub, type OrderLine } from "../../lib/orders"
import { Feedback } from "../forms"

const Context = createContext<{
  cart?: Cart; pending: boolean; change: (items: OrderLine[]) => void
} | null>(null)
const maximumOrderLines = 50
const maximumBoxes = 10000
const positions = (items: OrderLine[]) => items.map(({ variant_id, quantity }) => ({ variant_id, quantity }))

function legacyDraft(storageKey: string, legacyKey?: string) {
  try {
    const current = localStorage.getItem(storageKey)
    const legacy = legacyKey ? sessionStorage.getItem(legacyKey) : null
    const saved = current ?? legacy
    if (!saved) return
    const draft: { id: string; items: OrderLine[] } = JSON.parse(saved)
    if (typeof draft?.id !== "string" || !Array.isArray(draft.items) || !draft.items.length) return
    return {
      command: { action: "import" as const, draft_id: draft.id, items: positions(draft.items) },
      clear() {
        if (localStorage.getItem(storageKey) === current) localStorage.removeItem(storageKey)
        if (legacyKey && sessionStorage.getItem(legacyKey) === legacy) sessionStorage.removeItem(legacyKey)
      },
    }
  } catch {
    return undefined
  }
}

export function OrderDraft({ storageKey, legacyKey, children, summaryAfterProducts = false }: {
  storageKey: string
  legacyKey?: string
  children?: ReactNode
  summaryAfterProducts?: boolean
}) {
  const [cart, setCart] = useState<Cart>()
  const [error, setError] = useState<string>()
  const [orderId, setOrderId] = useState<string>()
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const mutation = useRef(0)

  useEffect(() => {
    let active = true
    let refreshing = false
    async function refresh() {
      if (busy.current || refreshing) return
      refreshing = true
      const before = mutation.current
      const draft = legacyDraft(storageKey, legacyKey)
      try {
        let result = await cartAction(storageKey, draft?.command)
        if (draft && result.import_processed) draft.clear()
        if (draft && !result.cart) result = { ...await cartAction(storageKey), error: result.error }
        if (active && before === mutation.current) {
          if (result.cart) setCart(result.cart)
          setError(result.error)
        }
      } catch {
        if (active && before === mutation.current) setError("Не удалось загрузить корзину. Обновите страницу.")
      } finally {
        refreshing = false
      }
    }
    void refresh()
    window.addEventListener("focus", refresh)
    return () => { active = false; window.removeEventListener("focus", refresh) }
  }, [storageKey, legacyKey])

  async function run(command: CartCommand) {
    if (busy.current) return
    busy.current = true
    mutation.current += 1
    setPending(true)
    setOrderId(undefined)
    try {
      const result = await cartAction(storageKey, command)
      if (result.cart) setCart(result.cart)
      setError(result.error)
      setOrderId(result.order_id)
    } catch {
      setError("Сервер не подтвердил действие. Попробуйте ещё раз.")
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  const items = cart?.items ?? []
  const total = items.reduce((sum, item) => sum + item.unit_amount_kopecks * item.quantity, 0)
  const remaining = Math.max(0, minimumOrderKopecks - total)
  const unavailable = items.some(item => !item.available)
  const change = (next: OrderLine[]) => {
    if (cart) void run({ action: "edit", revision: cart.revision, items: positions(next) })
  }

  return <Context value={{ cart, pending, change }}>
    {summaryAfterProducts && children}
    {(!summaryAfterProducts || items.length > 0 || orderId || error) && <section id="order-draft" className="panel mb-5 grid gap-3 scroll-mt-4" aria-labelledby="draft-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="draft-heading">Заявка на заказ</h2>
        {summaryAfterProducts && <Link href="/cart" prefetch={false}>Открыть корзину</Link>}
      </div>
      {orderId && <p role="status">Заявка отправлена. <Link href={`/orders/${orderId}`}>Открыть заявку</Link></p>}
      <Feedback error={error} />
      {!cart && !error && <p role="status">Загружаем корзину…</p>}
      {cart && !items.length && !orderId && <p>Добавьте нужные варианты из <Link href="/products">каталога</Link>.</p>}
      {cart && items.length > 0 && <form className="grid gap-4" onSubmit={event => {
        event.preventDefault()
        if (!pending && !remaining && !unavailable) void run({ action: "submit", revision: cart.revision })
      }}>
        <ul className="divide-y divide-[#cbd0c2]">
          {items.map(line => {
            const photo = photoUrl(line.thumbnail)
            return <li key={line.variant_id} className="flex flex-wrap items-end gap-3 py-3">
              {photo && <Image src={photo} alt="" width={88} height={88} unoptimized />}
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-semibold">{line.product_title} · {line.variant_title}</p>
                <p>{line.available ? `${rub(line.unit_amount_kopecks)} за коробку` : "Недоступно для заказа"}</p>
              </div>
              <label className="w-24">Коробок
                <input key={cart.revision} type="number" min={1} max={maximumBoxes} step={1} defaultValue={line.quantity} disabled={pending || !line.available}
                  aria-label={`Количество коробок: ${line.product_title} · ${line.variant_title}`}
                  onBlur={event => {
                    const quantity = event.target.valueAsNumber
                    if (Number.isInteger(quantity) && quantity >= 1 && quantity <= maximumBoxes && quantity !== line.quantity) {
                      change(items.map(item => item.variant_id === line.variant_id ? { ...item, quantity } : item))
                    }
                    event.target.value = String(line.quantity)
                  }}
                  onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur() } }} />
              </label>
              <button type="button" className="secondary" disabled={pending} onClick={() => change(items.filter(item => item.variant_id !== line.variant_id))}
                aria-label={`Убрать: ${line.product_title} · ${line.variant_title}`}>Убрать</button>
            </li>
          })}
        </ul>
        <div className="cart-total grid gap-3">
          <p className="font-semibold">По каталогу {rub(total)}</p>
          {remaining > 0 && <p role="status">До минимальной суммы заявки осталось {rub(remaining)}.</p>}
          <p className="text-sm">Чтобы сохранить новое количество, нажмите Enter или перейдите к другому полю.</p>
          <p className="text-sm">Сервер рассчитает цену при отправке заявки. Менеджер проверит наличие и подтвердит заказ.</p>
          <button type="submit" className="justify-self-start" disabled={pending || remaining > 0 || unavailable}>{pending ? "Сохраняем…" : "Отправить заявку"}</button>
        </div>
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
  const { cart, pending, change } = context
  const items = cart?.items ?? []
  const existing = items.find(item => item.variant_id === line.variant_id)
  const limitReached = existing ? existing.quantity >= maximumBoxes : items.length >= maximumOrderLines
  return <button type="button" className={className} disabled={!cart || pending || limitReached}
    aria-label={`${label}: ${line.product_title} · ${line.variant_title}`}
    onClick={() => change(existing
      ? items.map(item => item.variant_id === line.variant_id ? { ...line, quantity: item.quantity + 1 } : item)
      : [...items, line])}>
    {existing ? `В заявке ${existing.quantity} · +1` : label}
  </button>
}
