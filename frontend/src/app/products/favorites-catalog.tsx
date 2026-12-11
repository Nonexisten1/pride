"use client"

import Image from "next/image"
import Link from "next/link"
import type { ReactNode } from "react"
import { useFavorites } from "../favorites/provider"

type Card = { id: string; handle: string; title: string; view: ReactNode }

export function FavoritesCatalog({ categories, cards, decoration, onlyFavorites }: {
  categories?: ReactNode; cards: Card[]; decoration?: ReactNode; onlyFavorites: boolean
}) {
  const { ids, disabled, error, toggle, sync } = useFavorites()
  const visible = onlyFavorites ? cards.filter(card => ids.has(card.id)) : cards

  return <>
    <nav aria-label="Фильтры каталога">
      <ul className={categories ? "pride-product-categories" : "pride-empty-catalog-filters"}>
        {categories}
        <li><Link href="/products?favorites=1"
          aria-current={onlyFavorites ? "page" : undefined}>Избранное</Link></li>
      </ul>
    </nav>
    {error && <div className="pride-favorites-status">
      <p role="status">Не удалось обновить избранное.</p>
      <button type="button" onClick={sync}>Повторить</button>
    </div>}
    {onlyFavorites && visible.length === 0 && !disabled && <p role="status">Нет товаров в избранном.</p>}
    <ul className="pride-product-grid">
      {visible.map(({ id, handle, title, view }) => <li key={id} className="pride-product-card" data-product-handle={handle}>
        {view}
        <button type="button" className="pride-product-favorite" aria-label={`Избранное: ${title}`}
          aria-pressed={ids.has(id)} disabled={disabled} onClick={() => toggle(id)}>
          <Image className="pride-heart-default" src="/pride-catalog/favorite-default.png" alt="" width={43} height={40} unoptimized />
          <Image className="pride-heart-active" src="/pride-catalog/favorite-active.png" alt="" width={43} height={40} unoptimized />
        </button>
      </li>)}
      {!onlyFavorites && decoration}
    </ul>
  </>
}
