"use client"

import Link from "next/link"
import { useActionState, useEffect, useState } from "react"
import { Feedback } from "../../forms"
import { activateManager, previewManagerInvitation } from "./actions"

export default function ActivateManagerPage() {
  const [result, submit, pending] = useActionState(activateManager, {})
  const [passwordError, setPasswordError] = useState("")
  const [invitation, setInvitation] = useState<{ token?: string; email?: string; error?: string }>({})
  useEffect(() => {
    const token = window.location.hash.slice(1)
    if (!/^[a-f0-9]{64}$/.test(token)) {
      setInvitation({ error: "Откройте полную ссылку из приглашения." })
      return
    }
    let ignore = false
    void previewManagerInvitation(token).then(preview => {
      if (!ignore) setInvitation({ token, ...preview })
    })
    return () => { ignore = true }
  }, [])

  return <section className="max-w-lg">
    <h1>Активировать доступ менеджера</h1>
    {result.email ? <div className="grid gap-3">
      <Feedback success={`Доступ активирован для ${result.email}.`} />
      <Link href="/staff/login">Войти в кабинет сотрудника</Link>
    </div> : invitation.error ? <Feedback error={invitation.error} />
      : !invitation.email ? <p role="status">Проверяем приглашение…</p>
      : <form className="panel grid gap-4" action={submit} onSubmit={event => {
        const data = new FormData(event.currentTarget)
        if (data.get("password") !== data.get("confirmation")) {
          event.preventDefault()
          setPasswordError("Пароли должны совпадать.")
        }
      }}>
        <input type="hidden" name="token" value={invitation.token} />
        <p>Приглашение для <strong>{invitation.email}</strong></p>
        <label>Имя<input name="first_name" autoComplete="given-name" maxLength={100} required /></label>
        <label>Фамилия<input name="last_name" autoComplete="family-name" maxLength={100} required /></label>
        <label>Новый пароль<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
        <label>Повторите пароль<input type="password" name="confirmation" onChange={() => setPasswordError("")} aria-invalid={Boolean(passwordError)} autoComplete="new-password" minLength={12} maxLength={128} required /></label>
        <Feedback error={passwordError} />
        <p className="text-sm">От 12 до 128 символов.</p>
        <Feedback error={result.error} />
        <button type="submit" className="justify-self-start" disabled={pending}>{pending ? "Сохраняем…" : "Активировать доступ"}</button>
      </form>}
  </section>
}
