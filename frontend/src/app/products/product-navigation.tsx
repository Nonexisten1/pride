"use client"

import Link from "next/link"
import { useLayoutEffect, type ComponentProps } from "react"

let catalogScroll = 0
let restoreCatalogScroll = false

type ProductLinkProps = Pick<ComponentProps<typeof Link>, "children" | "className" | "href">

export function ProductLink({ href, ...props }: ProductLinkProps) {
  const returning = href === "/products"

  return <Link
    {...props}
    href={href}
    prefetch={false}
    scroll={!returning}
    transitionTypes={[returning ? "pride-product-close" : "pride-product-open"]}
    onNavigate={() => {
      restoreCatalogScroll = returning
      if (!returning) catalogScroll = window.scrollY
    }}
  />
}

export function RestoreProductCatalogScroll() {
  useLayoutEffect(() => {
    if (restoreCatalogScroll) window.scrollTo({ top: catalogScroll, behavior: "instant" })
    restoreCatalogScroll = false
    catalogScroll = 0
  }, [])

  return null
}
