"use client"

import Link from "next/link"
import { useLayoutEffect, type ComponentProps } from "react"

let homeScroll = 0
let restoreHomeScroll = false

export function clearCatalogMotion() {
  const root = document.documentElement
  const motion = root.dataset.prideCatalogMotion
  if (!motion) return

  function clearWhenFinished() {
    if (root.dataset.prideCatalogMotion !== motion) return
    if (root.matches(":active-view-transition")) {
      requestAnimationFrame(clearWhenFinished)
    } else {
      delete root.dataset.prideCatalogMotion
    }
  }
  requestAnimationFrame(clearWhenFinished)
}

type CatalogLinkProps = Pick<ComponentProps<typeof Link>, "aria-label" | "children" | "className"> & {
  href: "/" | "/products"
}

export function PrideCatalogLink({ href, ...props }: CatalogLinkProps) {
  const returningHome = href === "/"

  return <Link
    {...props}
    href={href}
    scroll={!returningHome}
    transitionTypes={[returningHome ? "pride-catalog-close" : "pride-catalog-open"]}
    onNavigate={() => {
      if (CSS.supports("selector(:active-view-transition)")) {
        document.documentElement.dataset.prideCatalogMotion = returningHome ? "close" : "open"
      }
      restoreHomeScroll = returningHome
      if (returningHome) {
        document.documentElement.style.setProperty("--pride-catalog-scroll", `${window.scrollY}px`)
      } else {
        homeScroll = window.scrollY
      }
    }}
  />
}

export function RestoreHomeScroll() {
  useLayoutEffect(() => {
    clearCatalogMotion()
    if (!restoreHomeScroll) return

    // Restore before the browser captures the returning page for the transition.
    window.scrollTo({ top: homeScroll, behavior: "instant" })
    restoreHomeScroll = false
    homeScroll = 0
  }, [])

  return null
}
