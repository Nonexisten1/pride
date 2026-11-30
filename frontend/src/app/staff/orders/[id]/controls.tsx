"use client"

import { useActionState, useState, useTransition } from "react"
import { Feedback } from "../../../forms"
import { rub } from "../../../../lib/orders"
import type { OrderLine } from "../../../../lib/orders"
import { readProposalCatalog, updateOrder } from "../actions"

export function OrderControls({ id, operations }: { id: string; operations: { key: string; label: string }[] }) {
  const [result, submit, pending] = useActionState(updateOrder.bind(null, id), {})
  if (!operations.length) return null
  return <form action={submit} className="mt-5 grid gap-3">
    <Feedback error={result.error} />
    <div className="flex flex-wrap gap-3">
      {operations.map(operation => <button key={operation.key} name="operation" value={operation.key} disabled={pending}>
        {operation.label}
      </button>)}
    </div>
  </form>
}

type Selection = { variant_id: string; title: string; quantity: number }
type Catalog = NonNullable<Awaited<ReturnType<typeof readProposalCatalog>>["catalog"]>

export function ProposalEditor({ id, original }: { id: string; original: OrderLine[] }) {
  const [result, submit, saving] = useActionState(updateOrder.bind(null, id), {})
  const [loading, startTransition] = useTransition()
  const [page, setPage] = useState<{ data: Catalog; offset: number }>()
  const [loadError, setLoadError] = useState<string>()
  const [failedOffset, setFailedOffset] = useState(0)
  const [items, setItems] = useState<Selection[]>([])
  const busy = loading || saving

  function load(offset: number) {
    setLoadError(undefined)
    startTransition(async () => {
      const result = await readProposalCatalog(offset)
      if (result.catalog) setPage({ data: result.catalog, offset })
      else {
        setLoadError(result.error)
        setFailedOffset(offset)
      }
    })
  }

  return <section className="panel grid gap-3">
    <h2>Предложить дополнительные позиции</h2>
    {!page && !loadError && <button className="secondary justify-self-start" disabled={busy} onClick={() => load(0)}>
      {loading ? "Загружаем…" : "Открыть каталог товаров"}
    </button>}
    {loadError && <>
      <Feedback error={loadError} />
      <button className="secondary justify-self-start" disabled={busy} onClick={() => load(failedOffset)}>Загрузить снова</button>
    </>}
    {page && <>
      <div className="grid gap-3">
        {!page.data.products.length && <p>На этой странице нет товаров.</p>}
        {page.data.products.map(product => <div key={product.id}>
          <p className="font-semibold">{product.title}</p>
          <ul className="divide-y divide-[#cbd0c2]">
            {product.variants.map(variant => {
              const price = original.find(line => line.variant_id === variant.id)?.unit_amount_kopecks ?? variant.unit_amount_kopecks
              const selected = items.some(item => item.variant_id === variant.id)
              const title = `${product.title} · ${variant.title}`
              return <li key={variant.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{variant.title}{variant.sku && ` · ${variant.sku}`}</span>
                {price === null ? <span>Нет цены в рублях</span> : <div className="flex items-center gap-3">
                  <span>{rub(price)}</span>
                  <button type="button" className="secondary" disabled={busy || selected || items.length >= 50}
                    aria-label={`Добавить ${title}`}
                    onClick={() => setItems(current => [...current, { variant_id: variant.id, title, quantity: 1 }])}>
                    {selected ? "Добавлено" : "Добавить"}
                  </button>
                </div>}
              </li>
            })}
          </ul>
        </div>)}
      </div>
      <nav className="flex flex-wrap items-center gap-3" aria-label="Страницы каталога предложений">
        {page.offset > 0 && <button className="secondary" disabled={busy} onClick={() => load(page.offset - 30)}>Назад</button>}
        <span>Страница {page.offset / 30 + 1}</span>
        {page.offset + 30 < page.data.count && page.offset + 30 <= 100000 &&
          <button className="secondary" disabled={busy} onClick={() => load(page.offset + 30)}>Дальше</button>}
      </nav>
    </>}
    {items.length > 0 && <form action={submit} className="grid gap-3 border-t border-[#cbd0c2] pt-3">
      <input type="hidden" name="operation" value="proposal" />
      <input type="hidden" name="positions" value={JSON.stringify(items.map(({ variant_id, quantity }) => ({ variant_id, quantity })))} />
      <ul className="divide-y divide-[#cbd0c2]">
        {items.map(item => <li key={item.variant_id} className="flex flex-wrap items-end justify-between gap-3 py-3">
          <span>{item.title}</span>
          <label className="w-28">Кол-во
            <input type="number" min={1} max={10000} step={1} aria-label={`Количество: ${item.title}`}
              value={item.quantity} disabled={busy} onChange={event => {
                const quantity = event.target.valueAsNumber
                if (Number.isInteger(quantity) && quantity >= 1 && quantity <= 10000) {
                  setItems(current => current.map(line => line.variant_id === item.variant_id ? { ...line, quantity } : line))
                }
              }} />
          </label>
          <button type="button" className="secondary" disabled={busy}
            aria-label={`Убрать ${item.title}`}
            onClick={() => setItems(current => current.filter(line => line.variant_id !== item.variant_id))}>Убрать</button>
        </li>)}
      </ul>
      <Feedback error={result.error} />
      <button className="justify-self-start" disabled={busy}>{saving ? "Отправляем…" : "Отправить предложение"}</button>
    </form>}
  </section>
}

