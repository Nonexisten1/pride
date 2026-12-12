"use client"

import { useEffect } from "react"
import { visibleReceipts } from "../../lib/chat"
import { recordRead } from "./actions"

export function Receipts({ company, revision }: { company?: string; revision: string }) {
  useEffect(() => {
    let retry: number | undefined
    const observer = new IntersectionObserver(entries => {
      const ids = visibleReceipts(entries, document.visibilityState)
      if (!ids.length) return
      void recordRead(company, ids).catch(() => {
        window.clearTimeout(retry)
        retry = window.setTimeout(observe, 5000)
      })
    }, { threshold: [0, 0.001] })
    function observe() {
      observer.disconnect()
      if (document.visibilityState === "visible") {
        document.querySelectorAll("[data-unread]").forEach(node => observer.observe(node))
      }
    }
    observe()
    document.addEventListener("visibilitychange", observe)
    return () => {
      window.clearTimeout(retry)
      observer.disconnect()
      document.removeEventListener("visibilitychange", observe)
    }
  }, [company, revision])
  return null
}
