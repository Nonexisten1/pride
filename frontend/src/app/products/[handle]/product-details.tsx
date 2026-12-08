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
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null)
  const [variantIndex, setVariantIndex] = useState(0)
  const variant = product.variants[variantIndex] ?? product.variants[0]
  const images = variant.images?.length ? variant.images : product.images
  const price = prices?.[variant.id]
  const colors = new Map(product.variants.map(item => [item.color?.id, item.color]))
  const hasColors = colors.size > 1 && product.variants.some(item => item.color)
  const otherColorImages = hasColors ? new Set(product.variants
    .filter(item => item.color?.id !== variant.color?.id)
    .flatMap(item => (item.images ?? []).map(image => image.url))) : new Set<string>()
  const colorPhotoIndex = variant.images?.findIndex(image => !otherColorImages.has(image.url)) ?? -1
  const photoIndex = selectedPhotoIndex ?? Math.max(0, colorPhotoIndex)
  const photo = images[photoIndex] ?? images[0]
  const selectableVariants = product.variants.flatMap((item, index) =>
    !hasColors || item.color?.id === variant.color?.id ? [{ item, index }] : [])

  function chooseVariant(index: number) {
    setVariantIndex(index)
    setSelectedPhotoIndex(null)
  }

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
        {images.map((image, index) => <button key={index} type="button" aria-pressed={index === photoIndex}
          aria-label={image.alt || `Фото ${index + 1}`} onClick={() => setSelectedPhotoIndex(index)}>
          <Image src={image.url} alt="" width={79} height={101} unoptimized />
        </button>)}
      </div>
      {selectableVariants.length > 1 && <label className="pride-product-variant">
        Исполнение
        <select value={variantIndex} onChange={event => chooseVariant(Number(event.target.value))}>
          {selectableVariants.map(({ item, index }) => <option key={item.id} value={index}>{item.title} · {item.sku}</option>)}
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
        {hasColors && <fieldset className="pride-product-colors">
          <legend>Цвета:</legend>
          <div>
            {Array.from(colors, ([id, color]) => {
              const label = color?.label ?? "Без цвета"
              return <button key={id ?? ""} type="button" aria-label={label} title={label}
                aria-pressed={variant.color?.id === id} style={color?.hex ? { backgroundColor: color.hex } : undefined}
                onClick={() => chooseVariant(product.variants.findIndex(item => item.color?.id === id))}>
                {color?.hex ? null : label}
              </button>
            })}
          </div>
        </fieldset>}
        {product.description && <p>{product.description}</p>}
        <dl>
          <div><dt>Количество в индивидуальной упаковке:</dt> <dd>{variant.items_per_pack} шт</dd></div>
          <div><dt>Количество в транспортной упаковке:</dt> <dd>{variant.items_per_box} шт</dd></div>
          <div><dt>Артикул:</dt> <dd>{variant.sku}</dd></div>
          {variant.color && <div><dt>Цвет:</dt> <dd>{variant.color.label}</dd></div>}
        </dl>
      </div>
    </div>
  </div>
}
