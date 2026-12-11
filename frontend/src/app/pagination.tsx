import Link from "next/link"

export const limit = 30
const maxOffset = Math.floor(100000 / limit) * limit

export function pageOffset(page: string | string[] | undefined) {
  const number = typeof page === "string" && /^\d+$/.test(page) ? Number(page) : 1
  return Math.min(maxOffset, (Math.max(number, 1) - 1) * limit)
}

export function Pagination({ path, count, offset, label }: { path: string; count: number; offset: number; label: string }) {
  const current = offset / limit + 1
  const next = offset + limit < count && offset < maxOffset
  if (current === 1 && !next) return null
  const url = new URL(path, "http://localhost")
  function href(page: number) {
    url.searchParams.set("page", String(page))
    return url.pathname + url.search + url.hash
  }
  return <nav className="mt-6 flex flex-wrap items-center gap-5" aria-label={label}>
    {current > 1 && <Link prefetch={false} href={href(current - 1)}>Назад</Link>}
    <span>Страница {current}</span>
    {next && <Link prefetch={false} href={href(current + 1)}>Дальше</Link>}
  </nav>
}

