import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { PrideSite } from "../pride-site"
import { portal } from "../../lib/portal"
import type { PublicCatalogPage, PublicProduct } from "../../lib/public-catalog"
import { ProductLink, RestoreProductCatalogScroll } from "./product-navigation"
import "./products.css"

export const metadata: Metadata = { title: "Хозяйственные товары — Pride" }

const assets = "/pride-catalog/"
const photoSizes = "(max-width: 620px) 50vw, (max-width: 960px) 33vw, 290px"
export default async function Products() {
  const products: PublicProduct[] = []
  let offset: number | null = 0
  do {
    const page: PublicCatalogPage =
      await portal(`/portal/public-catalog?limit=100&offset=${offset}`)
    products.push(...page.products)
    offset = page.next_offset
  } while (offset !== null)

  return <PrideSite catalog>
    <RestoreProductCatalogScroll />
    <section className="pride-wrap pride-products" aria-labelledby="products-title">
      <h1 id="products-title">Каталог товаров</h1>
      <nav className="pride-product-breadcrumbs" aria-label="Хлебные крошки">
        <Link href="/">Главная</Link>
        <Image src={assets + "imgVector2.svg"} alt="" width={108} height={1} />
        <span aria-current="page">Все товары</span>
      </nav>
      <ul className="pride-product-categories" aria-label="Категории товаров">
        <li><strong>Хозяйственные</strong></li>
        <li>Для тела и бани</li>
        <li>Салфетки и тряпки</li>
        <li>Автомобильные</li>
      </ul>
      {products.length === 0 && <p>В каталоге пока нет опубликованных товаров.</p>}
      <ul className="pride-product-grid">
        {products.map(({ id, handle, title, description, images: [photo, hoverPhoto] }) => (
          <li key={id} data-product-handle={handle}>
            <ProductLink className="pride-product-link" href={`/products/${encodeURIComponent(handle)}`}>
              <div className="pride-product-photo">
                <Image
                  className="pride-product-image"
                  src={photo.url}
                  alt={photo.alt ?? ""}
                  unoptimized
                  fill
                  sizes={photoSizes}
                />
                {hoverPhoto && <span className="pride-product-hover" aria-hidden="true">
                  <Image className="pride-product-image" src={hoverPhoto.url} alt="" unoptimized fill sizes={photoSizes} />
                </span>}
                <Image className="pride-product-mark" src={assets + "imgVector.svg"} alt="" width={37} height={32} />
              </div>
              <div className="pride-product-copy">
                <h2>{title}</h2>
                {description && <p>{description}</p>}
              </div>
            </ProductLink>
          </li>
        ))}
        <li className="pride-product-decoration" aria-hidden="true">
          <Image src={assets + "imgVector4.svg"} alt="" width={22} height={18} />
          <Image src={assets + "imgIcon1.svg"} alt="" width={30} height={28} />
        </li>
      </ul>
    </section>
  </PrideSite>
}
