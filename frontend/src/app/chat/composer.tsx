"use client"

import { useActionState, useRef, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { chatAttachmentError } from "../../lib/chat"
import { Feedback } from "../forms"
import { moscowDate } from "../../lib/orders"
import type { ChatMessage, Recipient } from "../../lib/chat"
import { repeatCopy, sendMessage } from "./actions"

const subscribe = () => () => {}

export function ChatComposer({ company, order, recipients = [] }: { company?: string; order?: string; recipients?: Recipient[] }) {
  const router = useRouter()
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false)
  const [copy, setCopy] = useState(false)
  const [text, setText] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [fileInputKey, setFileInputKey] = useState(0)
  const requestId = useRef<string>(undefined)

  function clearAttachment() {
    setFiles([])
    setFileInputKey(value => value + 1)
    requestId.current = undefined
  }

  const [result, submit, pending] = useActionState<{ error?: string; success?: string }, FormData>(async (_, form) => {
    const error = chatAttachmentError(files)
    if (error) return { error }
    const data = new FormData()
    if (company && copy) {
      if (!form.has("copy_to")) return { error: "Выберите получателей копии." }
      for (const id of form.getAll("copy_to")) data.append("copy_to", id)
    }
    requestId.current ??= crypto.randomUUID()
    data.set("request_id", requestId.current)
    data.set("text", text)
    for (const file of files) data.append("attachment", file)
    const outcome = await sendMessage(company, order, data)
    if (!outcome.sent) return { error: outcome.error }
    setCopy(false)
    setText("")
    clearAttachment()
    router.refresh()
    return { success: "Сообщение отправлено." }
  }, {})

  return <form action={submit} className="panel grid gap-4" aria-busy={pending}>
    {company && <h2>Новое сообщение</h2>}
    <label className="message-input"><span className={company ? undefined : "sr-only"}>Сообщение</span>
      <textarea rows={company ? 4 : 1} placeholder={company ? undefined : "Сообщение"}
        onKeyDown={event => {
          if (!company && event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            if (!pending && (text.trim() || files.length)) event.currentTarget.form?.requestSubmit()
          }
        }} maxLength={2000} value={text} disabled={pending} onChange={event => {
        setText(event.target.value)
        requestId.current = undefined
      }} />
    </label>
    <label className="message-attach"><span className={company ? undefined : "sr-only"}>Вложение</span>
      <input key={fileInputKey} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx" disabled={pending} onChange={event => {
        setFiles(Array.from(event.target.files ?? []))
        requestId.current = undefined
      }} />
    </label>
    <p className={company ? "text-sm" : "sr-only"}>До 5 файлов по 10 МиБ: PDF, JPEG, PNG, XLSX или DOCX.</p>
    {files.length > 0 && <div className="flex flex-wrap items-center gap-3">
      <p>{files.map(file => file.name).join(", ")}</p>
      <button type="button" className="secondary" onClick={clearAttachment} disabled={pending}>Убрать вложения</button>
    </div>}
    {company && recipients.length > 0 && <fieldset disabled={!hydrated || pending} className="grid gap-2">
      <label><input type="checkbox" checked={copy} onChange={event => {
        setCopy(event.target.checked)
        requestId.current = undefined
      }} /> Продублировать на почту</label>
      {copy && <Recipients recipients={recipients} />}
    </fieldset>}
    <Feedback {...result} />
    <button type="submit" className="justify-self-start" disabled={pending || (!text.trim() && !files.length)}>
      <span className={company ? undefined : "sr-only"}>{pending ? "Отправляем…" : "Отправить"}</span>
    </button>
  </form>
}


function Recipients({ recipients }: { recipients: Recipient[] }) {
  return <fieldset className="grid gap-2 pl-4">
    <legend>Получатели копии</legend>
    {recipients.map(({ owner_id, email, suggested }) => <label key={owner_id}>
      <input type="checkbox" name="copy_to" value={owner_id} defaultChecked={recipients.length === 1 || suggested} /> {email}
    </label>)}
  </fieldset>
}

const labels: Record<string, string> = {
  sent: "Отправлено", pending: "В очереди", retrying: "Повторная попытка", blocked: "Заблокировано",
  cancelled: "Отменено", failed: "Ошибка", unknown: "Результат неизвестен", processing: "Отправляется",
}

export function CopyMenu({ company, message, recipients }: { company: string; message: ChatMessage; recipients: Recipient[] }) {
  const router = useRouter()
  const request = useRef<string>(undefined)
  const [feedback, submit, pending] = useActionState(async (_: string, data: FormData) => {
    if (!data.has("copy_to")) return "Выберите получателей копии."
    request.current ??= crypto.randomUUID()
    data.set("request_id", request.current)
    if (!(await repeatCopy(company, message.id, data))) return "Не удалось подтвердить отправку. Проверьте историю."
    request.current = undefined
    router.refresh()
    return "Копия поставлена в очередь."
  }, "")
  return <details className="mt-3 text-sm">
    <summary className="cursor-pointer">Копии на почту</summary>
    {message.copies?.map(({ email, created_at, status }) => <p key={email + created_at}>
      {moscowDate(created_at)} · {email} · {labels[status] ?? status}
    </p>)}
    {message.can_copy && recipients.length > 0 && <form className="mt-3 grid gap-2" action={submit}>
      <Recipients recipients={recipients} />
      <button type="submit" className="secondary justify-self-start" disabled={pending}>Отправить копию</button>
      {feedback && <p role="status">{feedback}</p>}
    </form>}
  </details>
}
