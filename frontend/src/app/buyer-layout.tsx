import Link from "next/link"
import type { ReactNode } from "react"
import { logout } from "./actions"
import { BuyerNavigation } from "./buyer-navigation"
import { PrideFooter, prideFonts, PrideHeader } from "./pride-site"
import "./buyer.css"

export function BuyerLayout({ children }: { children: ReactNode }) {
  return <div className={`buyer-shell ${prideFonts}`}>
    <PrideHeader externalContacts>
      <div className="pride-nav-account-links">
        <Link className="pride-nav-glass" href="/products" prefetch={false}>Открыть каталог</Link>
        <form action={logout.bind(null, "customer")}><button type="submit" className="pride-nav-glass">Выйти</button></form>
      </div>
    </PrideHeader>
    <div className="pride-wrap buyer-workspace">
      <BuyerNavigation />
      <div className="buyer-content">{children}</div>
    </div>
    <PrideFooter />
  </div>
}
