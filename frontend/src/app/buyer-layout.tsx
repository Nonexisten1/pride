import Link from "next/link"
import type { ReactNode } from "react"
import localFont from "next/font/local"
import { BuyerNavigation } from "./buyer-navigation"
import { PrideFooter, prideFonts, PrideHeader } from "./pride-site"
import "./buyer.css"

const prata = localFont({ src: "../../public/pride-catalog/prata.ttf", variable: "--buyer-prata" })

export function BuyerLayout({ children }: { children: ReactNode }) {
  return <div className={`buyer-shell ${prideFonts} ${prata.variable}`}>
    <PrideHeader role="customer" />
    <div className="pride-wrap buyer-workspace">
      <BuyerNavigation />
      <div className="buyer-content">{children}</div>
    </div>
    <Link href="/products" className="buyer-catalog" prefetch={false}>Открыть каталог</Link>
    <PrideFooter />
  </div>
}
