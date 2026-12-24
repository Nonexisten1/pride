"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

export function LiveChat({ company, badge = false, refresh = !badge }: { company?: string; badge?: boolean; refresh?: boolean }) {
  const router = useRouter()
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    const endpoint = new URL("/chat-live", window.location.href)
    endpoint.protocol = window.location.protocol === "https:" ? "wss:" : "ws:"
    if (company) endpoint.searchParams.set("company", company)
    let socket: WebSocket
    let retry: number
    let active = true
    let delay = 1000
    let previous = ""
    function connect() {
      socket = new WebSocket(endpoint)
      socket.onmessage = ({ data }) => {
        if (!active) return
        delay = 1000
        setUnread(JSON.parse(data).unread)
        if (refresh && previous !== data && document.visibilityState === "visible") router.refresh()
        previous = data
      }
      socket.onclose = ({ code }) => {
        if (!active) return
        if (code === 1008) { router.refresh(); return }
        retry = window.setTimeout(connect, delay)
        delay = Math.min(delay * 2, 30000)
      }
    }
    function resume() {
      if (document.visibilityState !== "visible") return
      if (refresh) router.refresh()
      if (socket.readyState === WebSocket.CLOSED) {
        clearTimeout(retry)
        connect()
      }
    }
    connect()
    document.addEventListener("visibilitychange", resume)
    return () => {
      active = false
      socket.close()
      clearTimeout(retry)
      document.removeEventListener("visibilitychange", resume)
    }
  }, [company, refresh, router])
  return badge && unread > 0 ? <span className="ml-2 rounded-full bg-green-900 px-2 py-1 text-xs text-white"
    aria-label={`Непрочитанных сообщений: ${unread}`}>{unread}</span> : null
}
