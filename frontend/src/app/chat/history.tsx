"use client"

import { useLayoutEffect, useRef, type ReactNode } from "react"

export function History({ children, latest }: { children: ReactNode; latest?: string }) {
  const viewport = useRef<HTMLElement>(null)
  const following = useRef(true)
  useLayoutEffect(() => {
    if (viewport.current && following.current) viewport.current.scrollTop = viewport.current.scrollHeight
  }, [latest])

  return <section ref={viewport} className="panel mb-5" aria-label="История переписки"
    onScroll={({ currentTarget: area }) => {
      following.current = area.scrollHeight - area.clientHeight - area.scrollTop < 24
    }}>
    {children}
  </section>
}
