"use client"

import { useActionState, useState, useTransition } from "react"
import { Feedback } from "../../../forms"
import { lookupCompany, reviewApplication, type Match } from "../actions"
import type { Application } from "./page"

export function ReviewForm({ application, companyName }: { application: Application; companyName?: string }) {
  const [result, submit, pending] = useActionState(reviewApplication.bind(null, application.id), {})
  const [inn, setInn] = useState(application.inn ?? "")
  const [lookup, setLookup] = useState<{ inn: string; company?: Match | null; error?: string }>()
  const [checking, startLookup] = useTransition()
  const [choice, setChoice] = useState(false)
  const [checkedDetails, setCheckedDetails] = useState(false)
  const [checkedCompany, setCheckedCompany] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const [details, setDetails] = useState(application)
  const [newCompany, setNewCompany] = useState({ company_name: "", new_location: "" })
  const contactField = (name: "full_name" | "phone" | "position" | "company_location") => ({ name, value: details[name],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setDetails({ ...details, [name]: event.target.value }) })
  const companyField = (name: "company_name" | "new_location") => ({ name, value: newCompany[name],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setNewCompany({ ...newCompany, [name]: event.target.value }) })
  const search = lookup?.inn === inn ? lookup : undefined
  const invitation = result.invitation
  const link = invitation && `/activate#${invitation.token}`

  if (application.status === "rejected") return null
  if (application.status === "approved") return <section className="panel grid gap-3">
    <h2>Приглашение по заявке</h2>
    <p>{application.email}</p>
    <Feedback {...result} />
    <form action={submit} onSubmit={() => { setCopied(false); setCopyFailed(false) }}>
      <input type="hidden" name="operation" value="invite" />
      {result.replace && <input type="hidden" name="replace" value="true" />}
      <button type="submit" disabled={pending}>{result.replace ? "Подтвердить перевыпуск приглашения" : "Выдать приглашение"}</button>
    </form>
    {link && <>
      <p>Действует до {new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" }).format(new Date(invitation!.expires_at))} МСК.</p>
      <a href={link}>Открыть ссылку приглашения</a>
      <button type="button" className="secondary" onClick={async () => {
        try {
          await navigator.clipboard.writeText(`Приглашение в кабинет компании «${companyName ?? "Pride"}». ${new URL(link, window.location.origin)}`)
          setCopied(true); setCopyFailed(false)
        } catch { setCopied(false); setCopyFailed(true) }
      }}>Скопировать приглашение</button>
      {copied && <p role="status">Приглашение скопировано.</p>}
      {copyFailed && <p role="status">Скопируйте адрес ссылки вручную.</p>}
    </>}
  </section>

  return <section className="panel grid gap-4">
    <h2>Решение по заявке</h2>
    <form action={submit} className="grid gap-4">
      <input type="hidden" name="operation" value="approved" />
      <div className="grid gap-3 sm:grid-cols-2" onChange={() => { setCheckedDetails(false); setCheckedCompany(false) }}>
        <label>Имя и фамилия<input {...contactField("full_name")} maxLength={200} required /></label>
        <label>Телефон<input {...contactField("phone")} type="tel" maxLength={30} required /></label>
        <label>Должность<input {...contactField("position")} maxLength={150} required /></label>
        <label>Город или регион из анкеты<input {...contactField("company_location")} maxLength={250} required /></label>
      </div>
      <label>Проверяемый ИНН<input name="inn" value={inn} inputMode="numeric" maxLength={12} required onChange={event => {
        setInn(event.target.value); setLookup(undefined); setChoice(false); setCheckedCompany(false); setCheckedDetails(false)
      }} /></label>
      <button className="secondary justify-self-start" type="button" disabled={checking || !/^(?:\d{10}|\d{12})$/.test(inn)} onClick={() => {
        setChoice(false); setCheckedCompany(false)
        startLookup(async () => setLookup({ inn, ...await lookupCompany(inn) }))
      }}>{checking ? "Проверяем…" : "Найти компанию по ИНН"}</button>
      {search?.error && <Feedback error={search.error} />}
      {search?.company && <>
        <p>В реестре: <a href={`/staff/${search.company.id}`}>{search.company.company_name}</a> · {search.company.company_location}</p>
        <label><input type="checkbox" checked={choice} onChange={event => { setChoice(event.target.checked); setCheckedCompany(false) }} /> Выбрать эту компанию</label>
        {choice && <input type="hidden" name="company_id" value={search.company.id} />}
      </>}
      {search?.company === null && <>
        <p>В реестре Pride нет компании с этим ИНН.</p>
        <label><input type="checkbox" checked={choice} onChange={event => { setChoice(event.target.checked); setCheckedCompany(false) }} /> Создать компанию</label>
        {choice && <div className="grid gap-3 sm:grid-cols-2" onChange={() => setCheckedCompany(false)}>
          <label>Проверенное название компании<input {...companyField("company_name")} maxLength={250} required /></label>
          <label>Проверенный город компании<input {...companyField("new_location")} maxLength={250} required /></label>
        </div>}
      </>}
      <label><input type="checkbox" name="checked_details" checked={checkedDetails} onChange={event => setCheckedDetails(event.target.checked)} /> Проверил данные анкеты</label>
      <label><input type="checkbox" name="checked_company" checked={checkedCompany} onChange={event => setCheckedCompany(event.target.checked)} /> Проверил ИНН и убедился, что клиент представляет эту компанию</label>
      <Feedback {...result} />
      <button type="submit" className="justify-self-start" disabled={!search || checking || !choice || !checkedDetails || !checkedCompany || pending}>Принять заявку</button>
    </form>
    <form action={submit}>
      <input type="hidden" name="operation" value="rejected" />
      <button type="submit" className="secondary" disabled={pending}>Отклонить заявку</button>
    </form>
  </section>
}
