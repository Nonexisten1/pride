"use client"

import { useActionState, useEffect, useState } from "react"
import { activate, login, submitApplication, suggestCompanyName } from "./actions"
import type { Role } from "../lib/portal"

export function Feedback({ error, success }: { error?: string; success?: string }) {
  if (error) return <p className="notice error" role="alert">{error}</p>
  if (success) return <p className="notice" role="status">{success}</p>
  return null
}

const applicationFields = [
  { name: "full_name", label: "Имя и фамилия", max: 200 },
  { name: "phone", label: "Телефон", type: "tel", max: 30 },
  { name: "company_name", label: "Название компании", max: 250 },
  { name: "position", label: "Должность", max: 150 },
  { name: "company_location", label: "Город или регион", max: 250 },
  { name: "email", label: "Рабочий email", type: "email", max: 254 },
]

function localTimestamp(date: string, time: string) {
  if (!date || !time) return ""
  const local = new Date(`${date}T${time}:00`)
  if (!Number.isFinite(local.getTime())) return ""
  const offset = -local.getTimezoneOffset()
  const sign = offset >= 0 ? "+" : "-"
  const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, "0")
  const minutes = String(Math.abs(offset) % 60).padStart(2, "0")
  return `${date}T${time}:00${sign}${hours}:${minutes}`
}

export function ApplicationForm() {
  const [result, submit, pending] = useActionState(submitApplication, {})
  const [timezone, setTimezone] = useState("")
  useEffect(() => setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone), [])
  const [values, setValues] = useState<Record<string, string>>({})
  const inn = (values.inn ?? "").trim()
  const [suggestion, setSuggestion] = useState<{ inn: string; name: string | null; invalid?: boolean }>()
  useEffect(() => {
    if (!/^(?:\d{10}|\d{12})$/.test(inn)) return
    let cancelled = false
    const timer = setTimeout(async () => {
      const result = await suggestCompanyName(inn)
      if (!cancelled) setSuggestion({ inn, ...result })
    }, 350)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [inn])
  const valueFor = (name: string) => ({
    name, value: values[name] ?? "",
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const value = event.currentTarget.value
      setValues(previous => ({ ...previous, [name]: value }))
    },
  })
  if (result.success) return <div className="panel"><Feedback success={result.success} /></div>
  const callbackFrom = localTimestamp(values.date, values.from)
  const callbackUntil = localTimestamp(values.date, values.until)
  const clock = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", dateStyle: "short", timeStyle: "short" })
  return <form action={submit} className="panel grid gap-5">
    <input type="hidden" name="callback_timezone" value={timezone} />
    <input type="hidden" name="callback_from" value={callbackFrom} />
    <input type="hidden" name="callback_until" value={callbackUntil} />
    <div className="grid gap-4 sm:grid-cols-2">
      <label>ИНН организации или ИП<input {...valueFor("inn")} inputMode="numeric" pattern="[0-9]{10}|[0-9]{12}" maxLength={12} required /></label>
      {suggestion?.inn === inn && (suggestion.name
        ? <button className="secondary" type="button" onClick={() => setValues(previous => ({ ...previous, company_name: suggestion.name! }))}>Подставить: {suggestion.name}</button>
        : <p role="status">{suggestion.invalid ? "Проверьте контрольные цифры ИНН." : "Подсказки нет. Введите название и город вручную."}</p>)}
      {applicationFields.map(field => <label key={field.name}>{field.label}
        <input {...valueFor(field.name)} type={field.type ?? "text"} maxLength={field.max} required />
      </label>)}
    </div>
    <fieldset className="grid gap-3">
      <legend className="font-bold">Удобное время для звонка</legend>
      <p className="text-sm">Укажите местное время{timezone && ` (${timezone})`}. Менеджер звонит в будни с 08:00 до 17:00 МСК.</p>
      <div className="grid gap-3 sm:grid-cols-[1.3fr_1fr_1fr]">
        <label>Дата<input type="date" {...valueFor("date")} required /></label>
        <label>С<input type="time" {...valueFor("from")} required /></label>
        <label>До<input type="time" {...valueFor("until")} required /></label>
      </div>
      {callbackFrom && callbackUntil && <p className="text-sm">По Москве: {`${clock.format(new Date(callbackFrom))} — ${clock.format(new Date(callbackUntil))}`} МСК</p>}
    </fieldset>
    <Feedback {...result} />
    {result.registered && <a href="/forgot-password">Сбросить пароль</a>}
    <button type="submit" className="justify-self-start" disabled={pending || !timezone}>{pending ? "Отправляем…" : "Отправить заявку"}</button>
  </form>
}

export function LoginForm({ role, initialEmail = "" }: { role: Role; initialEmail?: string }) {
  const [result, submit, pending] = useActionState(login.bind(null, role), {})
  return <form className="panel grid gap-5" action={submit}>
    <label>Email<input name="email" type="email" autoComplete="username" maxLength={254} defaultValue={result.email ?? initialEmail} required /></label>
    <label>Пароль<input name="password" type="password" autoComplete="current-password" maxLength={128} required /></label>
    <Feedback {...result} />
    <button className="justify-self-start" disabled={pending}>{pending ? "Входим…" : "Войти"}</button>
  </form>
}

export function ActivationForm() {
  const [result, submit, pending] = useActionState(activate, {})
  const [token, setToken] = useState<string | null>(null)
  useEffect(() => {
    setToken(window.location.hash.slice(1))
  }, [])
  if (result.success) return <div className="grid gap-4">
    <Feedback success={result.success} />
    <LoginForm role="customer" initialEmail={result.email} />
  </div>
  if (token === null) return <p role="status">Проверяем ссылку…</p>
  if (!/^[a-f0-9]{64}$/.test(token)) return <Feedback error="Откройте полную ссылку из приглашения." />
  return <form className="panel grid gap-5" action={submit}>
    <input type="hidden" name="token" value={token} />
    <label>Новый пароль<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
    <label>Повторите пароль<input type="password" name="confirmation" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
    <p className="text-sm">От 12 до 128 символов.</p>
    <Feedback {...result} />
    <button className="justify-self-start" disabled={pending}>{pending ? "Сохраняем…" : "Установить пароль и войти"}</button>
  </form>
}
