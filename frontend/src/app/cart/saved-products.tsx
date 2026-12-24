import Image from "next/image"
import Link from "next/link"
import { rub } from "../../lib/orders"
import { photoUrl } from "../../lib/photo-url"
import { portal } from "../../lib/portal"
import { AddLine } from "../catalog/draft"
import { limit, Pagination } from "../pagination"
import { RemoveFavorite } from "./remove-favorite"

type SavedProduct = {
  id: string; title: string; handle: string; thumbnail: string | null
  variants: { id: string; title: string; unit_amount_kopecks: number | null }[]
}

export async function SavedProducts({ token, offset }: { token: string; offset: number }) {
  const { products, count } = await portal<{ products: SavedProduct[]; count: number }>(
    `/portal/catalog?favorites=1&limit=${limit}&offset=${offset}`, { token })
  return <>
    {!products.length && <p role="status">{offset ? "На этой странице товаров нет." : "Нет товаров в избранном."}</p>}
    <ul className="saved-products">
      {products.map(product => {
        const photo = photoUrl(product.thumbnail)
        return <li key={product.id}>
          {photo && <Image src={photo} alt="" width={88} height={88} unoptimized />}
          <div>
            <h2><Link href={`/products/${encodeURIComponent(product.handle)}`}>{product.title}</Link></h2>
            {product.variants.map(variant => <div key={variant.id} className="saved-variant">
              <span>{variant.title}</span>
              {variant.unit_amount_kopecks === null ? "Недоступно для заказа" : <>
                <span>{rub(variant.unit_amount_kopecks)} за коробку</span>
                <AddLine label="В корзину" line={{ variant_id: variant.id, product_title: product.title,
                  variant_title: variant.title, quantity: 1, unit_amount_kopecks: variant.unit_amount_kopecks }} />
              </>}
            </div>)}
          </div>
          <RemoveFavorite id={product.id} title={product.title} />
        </li>
      })}
    </ul>
    <Pagination path="/cart?tab=favorites" count={count} offset={offset} label="Страницы избранного" />
  </>
}
