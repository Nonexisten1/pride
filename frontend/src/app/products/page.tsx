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
export default async function Products({ searchParams }: {
  searchParams: Promise<{ category?: string | string[] }>
}) {
  const { category } = await searchParams
  const products: PublicProduct[] = []
  let offset: number | null = 0
  do {
    const page: PublicCatalogPage =
      await portal(`/portal/public-catalog?limit=100&offset=${offset}`)
    products.push(...page.products)
    offset = page.next_offset
  } while (offset !== null)

  const categories = new Map<string, NonNullable<PublicProduct["categories"]>[number]>()
  for (const product of products) {
    for (const entry of product.categories ?? []) categories.set(entry.id, entry)
  }
  const sections = [...categories.values()].sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))
  const active = typeof category === "string" ? categories.get(category) : undefined
  const visibleProducts = active
    ? products.filter(product => product.categories?.some(entry => entry.id === active.id))
    : products

  return <PrideSite catalog>
    <RestoreProductCatalogScroll />
    <section className="pride-wrap pride-products" aria-labelledby="products-title">
      <h1 id="products-title">Каталог товаров</h1>
      <nav className="pride-product-breadcrumbs" aria-label="Хлебные крошки">
        <Link href="/">Главная</Link>
        <Image src={assets + "imgVector2.svg"} alt="" width={108} height={1} />
        <Link href="/products" aria-current={active ? undefined : "page"}>Все товары</Link>
      </nav>
      {sections.length > 0 && <nav aria-label="Категории товаров">
        <ul className="pride-product-categories">
          {sections.map(({ id, name }) => <li key={id}>
            <Link href={{ pathname: "/products", query: { category: id } }}
              aria-current={active?.id === id ? "page" : undefined}>{name}</Link>
          </li>)}
        </ul>
      </nav>}
      {products.length === 0 && <p>В каталоге пока нет опубликованных товаров.</p>}
      <ul className="pride-product-grid">
        {visibleProducts.map(({ id, handle, title, description, images: [photo, hoverPhoto] }) => (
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
