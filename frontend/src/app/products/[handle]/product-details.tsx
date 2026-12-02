"use client"

import Image from "next/image"
import Link from "next/link"
import { useState } from "react"
import { minimumOrderKopecks } from "../../../lib/orders"
import type { PublicProduct } from "../../../lib/public-catalog"
import { AddLine } from "../../catalog/draft"

const productMoney = new Intl.NumberFormat("ru-RU", {
  style: "currency", currency: "RUB", minimumFractionDigits: 0,
})

export function ProductDetails({ product, prices }: {
  product: PublicProduct
  prices: Record<string, number | null> | null
}) {
  const [photoIndex, setPhotoIndex] = useState(0)
  const [variantIndex, setVariantIndex] = useState(0)
  const photo = product.images[photoIndex] ?? product.images[0]
  const variant = product.variants[variantIndex] ?? product.variants[0]
  const price = prices?.[variant.id]

  return <div className={`pride-product-detail-grid${prices === null ? " pride-product-guest" : ""}`}>
    <div className="pride-product-detail-photo">
      <Image src={photo.url} alt={photo.alt || product.title} fill unoptimized loading="eager"
        sizes="(max-width: 760px) 100vw, 630px" />
    </div>
    <div className="pride-product-detail-information">
      <h1 id="product-name">{product.title}</h1>
      {prices !== null && <p className="pride-product-price">
        {price == null ? "Недоступно для заказа" : <>{productMoney.format(price / 100)} <small>за коробку</small></>}
      </p>}
      <div className="pride-product-thumbnails" role="group" aria-label="Фотографии товара">
        {product.images.map((image, index) => <button key={index} type="button" aria-pressed={index === photoIndex}
          aria-label={image.alt || `Фото ${index + 1}`} onClick={() => setPhotoIndex(index)}>
          <Image src={image.url} alt="" width={79} height={101} unoptimized />
        </button>)}
      </div>
      {product.variants.length > 1 && <label className="pride-product-variant">
        Исполнение
        <select value={variantIndex} onChange={event => setVariantIndex(Number(event.target.value))}>
          {product.variants.map(({ id, title, sku }, index) => <option key={id} value={index}>{title} · {sku}</option>)}
        </select>
      </label>}
      {prices === null ? <Link className="pride-product-order" href="/apply">Регистрация</Link>
        : price != null && <AddLine className="pride-product-order" label="В корзину" line={{
          variant_id: variant.id,
          variant_title: variant.title,
          product_title: product.title,
          unit_amount_kopecks: price,
          quantity: 1,
        }} />}
      <p className="pride-product-minimum">*Минимальная сумма заказа от {productMoney.format(minimumOrderKopecks / 100)}</p>
      <div className="pride-product-specs">
        {product.description && <p>{product.description}</p>}
        <dl>
          <div><dt>Количество в индивидуальной упаковке:</dt> <dd>{variant.items_per_pack} шт</dd></div>
          <div><dt>Количество в транспортной упаковке:</dt> <dd>{variant.items_per_box} шт</dd></div>
          <div><dt>Артикул:</dt> <dd>{variant.sku}</dd></div>
        </dl>
      </div>
    </div>
  </div>
}
