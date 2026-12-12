"use client"

import { useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { saveBatch, suggest, type Action, type Source } from "../../lib/documents"
import { saveDocument } from "./actions"

const subscribe = () => () => {}

type Editor = { company: string; categories: string[]; recipients: {owner_id: string; email: string}[] }
type Description = { id: string; category: string; document_date: string | null; number: string | null; comment: string | null }
const labels = { create: "Добавить документ", edit: "Сохранить описание", cancel: "Аннулировать документ",
  replace: "Заменить файл", resend: "Отправить повторно" }

export function DocumentForm({ editor, action, doc, order, source, filename }: {
  editor: Editor; action: Action; doc?: Description; order?: string; source?: Source; filename?: string
}) {
  const router = useRouter()
  const ready = useSyncExternalStore(subscribe, () => true, () => false)
  const [status, setStatus] = useState("")
  const [busy, setBusy] = useState(false)
  const [category, setCategory] = useState(doc?.category ?? suggest(filename ?? "", editor.categories))
  const create = action === "create"
  if (!ready) return <p role="status">Загрузка формы…</p>
  return <form className="my-4 grid gap-3 rounded-xl border p-4" onSubmit={async event => {
    event.preventDefault()
    const form = event.currentTarget
    if (busy) return
    setBusy(true)
    setStatus("")
    try {
      const data = new FormData(form)
      const send = (part: FormData) => saveDocument(editor.company, action, { id: doc?.id, source, order }, part)
      if (create && !source && data.getAll("file").length > 1) {
        if (data.getAll("file").length > 10) return setStatus("Выберите не более 10 файлов.")
        const results = await saveBatch(data, send)
        setStatus(results.join("\n"))
        form.reset()
        setCategory("")
        router.refresh()
        return
      }
      const error = await send(data)
      if (error) return setStatus(error)
      setStatus("Сохранено")
      if (create) { form.reset(); setCategory("") }
      if (source) router.replace(`/staff/${editor.company}/documents`)
      router.refresh()
    } finally { setBusy(false) }
  }}>
    {source && <p>Из переписки: {filename}</p>}
    {((create && !source) || action === "replace") && <label>{create ? "До 10 файлов по 15 МиБ с общими реквизитами и получателями" : "Файл до 15 МиБ"}
      <input type="file" multiple={create} name="file" required accept=".pdf,.jpeg,.jpg,.png,.xlsx,.docx" onChange={event => {
        if (create) setCategory(event.target.files?.length === 1 ? suggest(event.target.files[0].name, editor.categories) : "")
      }} /></label>}
    {(create || action === "edit") && <>
      <label>Категория <select name="category" required value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">Выберите категорию</option>{editor.categories.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <label>Номер <input name="number" maxLength={100} defaultValue={doc?.number ?? ""} /></label>
      <label>Дата документа <input type="date" name="document_date" defaultValue={doc?.document_date?.slice(0,10)} /></label>
      <label>Комментарий <textarea name="comment" maxLength={2000} defaultValue={doc?.comment ?? ""} /></label>
    </>}
    {(create || action === "resend" || action === "replace") && <fieldset>
      <legend>{action === "replace" ? "Прежние активные получатели получат новую версию. Можно добавить других:" : "Получатели"}</legend>
      {editor.recipients.map(person => <label className="block" key={person.owner_id}>
        <input type="checkbox" name="recipient" value={person.owner_id} /> {person.email}</label>)}
    </fieldset>}
    {create && <label><input type="checkbox" name="manual" /> Уже отправлено вручную — не отправлять письмо</label>}
    {action === "cancel" && <label><input type="checkbox" required /> Закрыть скачивание и уведомить получателей</label>}
    <button className="justify-self-start rounded-lg bg-slate-900 px-4 py-2 text-white" type="submit" disabled={busy}>{labels[action]}</button>
    <span className="whitespace-pre-line" role="status">{status}</span>
  </form>
}
