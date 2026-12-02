"use client"

import { useActionState, useState } from "react"
import { Feedback } from "../../forms"
import { grantManager } from "./actions"

const expiryFormat = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "long", timeStyle: "short", timeZone: "Europe/Moscow",
})

export function GrantForm() {
  const [result, submit, pending] = useActionState(grantManager, {})
  const [email, setEmail] = useState("")
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const current = result.email === email.trim().toLowerCase() ? result : {}
  const letter = current.token && typeof window !== "undefined" ? [
    "Здравствуйте!",
    "Приглашаю вас в портал Pride в роли менеджера.",
    "Откройте ссылку и укажите имя, фамилию и новый пароль.",
    new URL(`/staff/activate#${current.token}`, window.location.origin).href,
    "Ссылка действует 72 часа с момента выпуска.",
  ].join("\n\n") : ""

  return <form action={submit} className="panel mb-6 grid max-w-xl gap-4" onSubmit={() => {
    setCopied(false)
    setCopyError(false)
  }}>
    <h2>Пригласить менеджера</h2>
    <label>Рабочий email
      <input type="email" autoComplete="email" name="email" maxLength={254} value={email}
        onChange={event => {
          setEmail(event.target.value)
          setCopied(false)
          setCopyError(false)
        }} required />
    </label>
    <Feedback error={result.error} />
    <button type="submit" className="justify-self-start" name="operation" value="lookup" disabled={pending}>Проверить email</button>
    {current.invitation_id && <input type="hidden" name="invitation_id" value={current.invitation_id} />}
    {current.expires_at && <input type="hidden" name="expires_at" value={current.expires_at} />}
    {current.user_id && <input type="hidden" name="user_id" value={current.user_id} />}
    {current.status === "unassigned" && <button type="submit" name="operation" value="grant" disabled={pending}
      onClick={event => { if (!window.confirm(`Назначить менеджером ${current.email}?`)) event.preventDefault() }}>
      Назначить менеджером
    </button>}
    {(current.status === "new" || current.status === "revoked") &&
      <button type="submit" name="operation" value="issue" disabled={pending}>Создать приглашение</button>}
    {current.status === "manager" && <p role="status">У сотрудника есть роль менеджера.</p>}
    {current.status === "administrator" && <p role="status">У сотрудника есть роль администратора.</p>}
    {current.status === "email_in_use" && <p role="status">Этот email занят другой учётной записью. Укажите другой рабочий email.</p>}
    {current.status === "revoked" && <p role="status">Приглашение отозвано.</p>}
    {current.status === "expired" && <p role="status">Срок приглашения истёк.</p>}
    {current.status === "pending" && current.expires_at &&
      <p role="status">Ожидает активации до {expiryFormat.format(new Date(current.expires_at))} по Москве.</p>}
    {(current.status === "pending" || current.status === "expired") && <div className="flex flex-wrap gap-3">
      <button type="submit" name="operation" value="replace" disabled={pending}
        onClick={event => { if (!window.confirm("Выпустить новую ссылку? Ссылка из предыдущего письма перестанет работать.")) event.preventDefault() }}>
        Выпустить новую ссылку
      </button>
      {current.status === "pending" && <button type="submit" name="operation" value="revoke" disabled={pending}
        onClick={event => { if (!window.confirm("Отозвать приглашение? Ссылка перестанет работать.")) event.preventDefault() }}>
        Отозвать
      </button>}
    </div>}
    {letter && <div className="grid gap-3">
      <label>Текст письма<textarea rows={8} value={letter} readOnly /></label>
      <button type="button" className="justify-self-start" onClick={async () => {
        try {
          await navigator.clipboard.writeText(letter)
          setCopied(true)
          setCopyError(false)
        } catch {
          setCopyError(true)
        }
      }}>Скопировать текст письма</button>
      <Feedback success={copied ? "Текст скопирован. Отправьте письмо из своей рабочей почты." : undefined}
        error={copyError ? "Скопируйте текст из поля письма вручную." : undefined} />
    </div>}
  </form>
}
