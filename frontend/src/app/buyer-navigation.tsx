"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { LiveChat } from "./chat/live"

const sections = [
  ["/account", "Личная информация"],
  ["/orders", "Мои заказы"],
  ["/cart", "Корзина"],
  ["/chat", "Сообщения"],
  ["/documents", "Документы"],
  ["/account/notifications", "Уведомления"],
]

export function BuyerNavigation() {
  const pathname = usePathname()
  const path = pathname === "/account/password" ? "/account" : pathname
  const detail = path.startsWith("/orders/")
  return <nav className="buyer-menu" aria-label="Разделы кабинета компании">
    {sections.map(([href, label]) => <Link key={href} href={href} prefetch={false}
      aria-current={href === path || (detail && href === "/orders") ? "page" : undefined}>
      {label}{href === "/chat" && <LiveChat badge refresh={path === "/chat" || detail} />}
    </Link>)}
  </nav>
}
