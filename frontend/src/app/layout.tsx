import type { Metadata } from "next"
import type { ReactNode } from "react"
import "./styles.css"

export const metadata: Metadata = { title: "Pride — портал покупателей" }

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="ru"><body>
    <header className="site-header"><nav aria-label="Основное меню">
      <a className="wordmark" href="/">Pride</a>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <a href="/account">Кабинет покупателя</a>
        <a href="/staff">Менеджерам</a>
      </div>
    </nav></header>
    <main id="main">{children}</main>
  </body></html>
}
