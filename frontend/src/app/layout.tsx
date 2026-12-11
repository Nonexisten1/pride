import type { Metadata } from "next"
import type { ReactNode } from "react"
import { session } from "../lib/portal"
import { FavoritesProvider } from "./favorites/provider"
import { favoritesSessionKey } from "./favorites/session-key"
import "./styles.css"

export const metadata: Metadata = { title: "Pride — портал покупателей" }

export default async function Layout({ children }: { children: ReactNode }) {
  const token = await session("customer")
  const sessionKey = token ? favoritesSessionKey(token) : undefined
  return <html lang="ru"><body>
    <header className="site-header"><nav aria-label="Основное меню">
      <a className="wordmark" href="/">Pride</a>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <a href="/account">Кабинет покупателя</a>
        <a href="/staff">Менеджерам</a>
      </div>
    </nav></header>
    <main id="main"><FavoritesProvider key={sessionKey ?? "guest"} sessionKey={sessionKey}>
      {children}
    </FavoritesProvider></main>
  </body></html>
}
