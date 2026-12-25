"use client"

import { useState } from "react"
import type { OrderLine } from "../../lib/orders"

export function OrderProducts({ items }: { items: OrderLine[] }) {
  const [offset, setOffset] = useState(0)
  const start = Math.min(offset, Math.max(0, items.length - 2))
  return <div className="order-products">
    {start > 0 && <button type="button" aria-label="Предыдущий товар" onClick={() => setOffset(start - 1)}>‹</button>}
    {items.slice(start, start + 2).map((line, index) => <div key={line.variant_id} style={{ gridColumn: index + 2 }}>
      <p>{line.product_title}</p>
      {line.variant_title && line.variant_title.toLowerCase() !== "default variant" && <p>{line.variant_title}</p>}
      <p>Кол-во позиций: {line.quantity}</p>
    </div>)}
    {start + 2 < items.length && <button type="button" aria-label="Следующий товар" onClick={() => setOffset(start + 1)}>›</button>}
  </div>
}
