"use client"

import { useActionState, useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { chatAttachmentError } from "../../lib/chat"
import { Feedback } from "../forms"
import { sendMessage } from "./actions"

export function ChatComposer({ company, order }: { company?: string; order?: string }) {
  const router = useRouter()
  const [text, setText] = useState("")
  const [attachment, setAttachment] = useState<File>()
  const [fileInputKey, setFileInputKey] = useState(0)
  const requestId = useRef<string>(undefined)
  const [refreshing, startRefresh] = useTransition()

  function clearAttachment() {
    setAttachment(undefined)
    setFileInputKey(value => value + 1)
    requestId.current = undefined
  }

  const [result, submit, pending] = useActionState<{ error?: string; success?: string }, FormData>(async () => {
    const error = attachment && chatAttachmentError(attachment)
    if (error) return { error }
    const data = new FormData()
    requestId.current ??= crypto.randomUUID()
    data.set("request_id", requestId.current)
    data.set("text", text)
    if (attachment) data.set("attachment", attachment)
    const outcome = await sendMessage(company, order, data)
    if (!outcome.sent) return { error: outcome.error }
    setText("")
    clearAttachment()
    router.refresh()
    return { success: "Сообщение отправлено." }
  }, {})

  useEffect(() => {
    if (pending || refreshing) return

    function refreshVisibleChat() {
      if (document.visibilityState === "visible") startRefresh(() => router.refresh())
    }

    const timer = window.setInterval(refreshVisibleChat, 8000)
    document.addEventListener("visibilitychange", refreshVisibleChat)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", refreshVisibleChat)
    }
  }, [pending, refreshing, router])

  return <form action={submit} className="panel grid gap-4" aria-busy={pending}>
    <h2>Новое сообщение</h2>
    <label>Сообщение
      <textarea rows={4} maxLength={2000} value={text} disabled={pending} onChange={event => {
        setText(event.target.value)
        requestId.current = undefined
      }} />
    </label>
    <label>Вложение
      <input key={fileInputKey} type="file" accept=".pdf,.jpg,.jpeg,.png,.xlsx" disabled={pending} onChange={event => {
        setAttachment(event.target.files?.[0])
        requestId.current = undefined
      }} />
    </label>
    <p className="text-sm">PDF, JPEG, PNG или XLSX до 1 МиБ.</p>
    {attachment && <div className="flex flex-wrap items-center gap-3">
      <p>Выбран файл {attachment.name}</p>
      <button type="button" className="secondary" onClick={clearAttachment} disabled={pending}>Убрать файл</button>
    </div>}
    <Feedback {...result} />
    <button className="justify-self-start" disabled={pending || (!text.trim() && !attachment)}>
      {pending ? "Отправляем…" : "Отправить"}
    </button>
  </form>
}

