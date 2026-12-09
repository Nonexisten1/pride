"use client"

import { useActionState, useEffect, useState } from "react"
import type { Role } from "../lib/portal"
import { Feedback } from "./forms"
import { changeAccountPassword, requestAccountPassword, resetAccountPassword } from "./password-actions"

function NewPasswordFields() {
  return <>
    <label>Новый пароль<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
    <label>Повторите пароль<input name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
    <p className="text-sm">От 12 до 128 символов.</p>
  </>
}

export function ChangePasswordForm({ role }: { role: Role }) {
  const [result, submit, pending] = useActionState(changeAccountPassword.bind(null, role), {})
  return <form action={submit} className="panel grid gap-5">
    <label>Текущий пароль<input name="current_password" type="password" autoComplete="current-password" maxLength={128} required /></label>
    <NewPasswordFields />
    <Feedback {...result} />
    <button type="submit" disabled={pending}>{pending ? "Сохраняем…" : "Сменить пароль"}</button>
  </form>
}

export function RequestPasswordForm({ role }: { role: Role }) {
  const [result, submit, pending] = useActionState(requestAccountPassword.bind(null, role), {})
  return <form action={submit} className="panel grid gap-5">
    <label>Email для входа<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
    <Feedback {...result} />
    <button type="submit" disabled={pending}>{pending ? "Отправляем…" : "Запросить ссылку"}</button>
  </form>
}

export function ResetPasswordForm() {
  const [result, submit, pending] = useActionState(resetAccountPassword, {})
  const [link, setLink] = useState<URLSearchParams | null>(null)
  useEffect(() => setLink(new URLSearchParams(window.location.hash.slice(1))), [])
  if (!link) return <p role="status">Проверяем ссылку…</p>
  const token = link.get("token")
  const role = link.get("actor")
  if (!token || (role !== "customer" && role !== "user")) return <Feedback error="Откройте полную ссылку из письма." />
  return <form action={submit} className="panel grid gap-5">
    <input type="hidden" name="token" value={token} />
    <input type="hidden" name="actor" value={role} />
    <NewPasswordFields />
    <Feedback {...result} />
    <button type="submit" disabled={pending}>{pending ? "Сохраняем…" : "Установить новый пароль"}</button>
  </form>
}
