"use client"

import Image from "next/image"
import { useState } from "react"
import type { OrderLine } from "../../lib/orders"
import { photoUrl } from "../../lib/photo-url"

function ProductPhoto({ line }: { line: OrderLine }) {
  const [failed, setFailed] = useState(false)
  const photo = photoUrl(line.thumbnail)
  const variant = line.variant_title && line.variant_title.toLowerCase() !== "default variant" ? line.variant_title : ""
  const title = [line.product_title, variant].filter(Boolean).join(" · ")
  return <div className="order-photo">
    {photo && !failed ? <Image src={photo} alt={title} width={183} height={266} unoptimized onError={() => setFailed(true)} /> : title}
  </div>
}

export function OrderProducts({ items }: { items: OrderLine[] }) {
  const [offset, setOffset] = useState(0)
  const start = Math.min(offset, Math.max(0, items.length - 2))
  return <div className="order-products" aria-live="polite">
    {start > 0 && <button className="order-prev" type="button" aria-label="Предыдущий товар" onClick={() => setOffset(start - 1)}>‹</button>}
    {items.slice(start, start + 2).map(line => <figure key={line.variant_id}>
      <ProductPhoto line={line} />
      <figcaption>Кол-во позиций: <strong>{line.quantity}</strong></figcaption>
    </figure>)}
    {start + 2 < items.length && <button className="order-next" type="button" aria-label="Следующий товар" onClick={() => setOffset(start + 1)}>›</button>}
  </div>
}
