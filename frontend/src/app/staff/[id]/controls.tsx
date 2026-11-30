"use client"

import { useActionState, useState } from "react"
import type { Company, Member } from "../../../lib/portal"
import { companyAction } from "../../actions"
import { Feedback } from "../../forms"

const memberStatus = { invited: "Приглашён", active: "Активен", disabled: "Доступ отключён" }

export function CompanyControls({ company, members, managers }: { company: Company; members: Member[]; managers: { user_id: string; email?: string }[] }) {
  const [result, submit, pending] = useActionState(companyAction.bind(null, company.id), {})
  const [email, setEmail] = useState(company.email)
  const [copyStatus, setCopyStatus] = useState("")
  const [fallback, setFallback] = useState("")
  const recipient = members.find(member => member.email === email.trim().toLowerCase())
  const invitation = result.invitation
  const expiration = invitation && new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "long", timeStyle: "short", timeZone: "Europe/Moscow",
  }).format(new Date(invitation.expires_at))

  async function copy() {
    if (!invitation) return
    const link = new URL("/activate", window.location.origin)
    link.hash = invitation.token
    const copyText = `Приглашение в кабинет компании «${company.company_name}». Установите пароль по ссылке: ${link.href}\nСсылка действует до ${expiration} МСК.`
    try {
      await navigator.clipboard.writeText(copyText)
      setCopyStatus("Приглашение скопировано.")
      setFallback("")
    } catch {
      setFallback(copyText)
      setCopyStatus("Скопируйте текст вручную.")
    }
  }

  function clearCopy() {
    setCopyStatus("")
    setFallback("")
  }

  return <div className="grid gap-5" aria-busy={pending}>
    <Feedback {...result} />
    {managers.length > 0 && <form action={submit} className="panel flex flex-wrap items-end gap-3" onSubmit={clearCopy}>
      <input type="hidden" name="operation" value="assign" />
      <label className="min-w-0 flex-1">Ответственный менеджер
        <select name="manager_id" defaultValue={company.manager_id ?? ""} required>
          <option value="" disabled>Выберите менеджера</option>
          {managers.map(manager => <option key={manager.user_id} value={manager.user_id}>{manager.email ?? manager.user_id}</option>)}
        </select>
      </label>
      <button disabled={pending}>Назначить</button>
    </form>}
    {!company.manager_id && <p className="notice">Администратор должен назначить ответственного менеджера.</p>}
    {company.manager_id && !members.some(member => member.status !== "invited") && <form action={submit} className="panel grid gap-3" onSubmit={clearCopy}>
      <input type="hidden" name="operation" value="decision" />
      <h2>Решение по заявке</h2>
      <div className="flex flex-wrap gap-3">
        <button name="status" value="approved" disabled={pending || company.status === "approved"}>Одобрить</button>
        <button className="secondary" name="status" value="rejected" disabled={pending || company.status === "rejected"}>Отклонить</button>
      </div>
    </form>}
    {company.status === "approved" && <section className="panel grid gap-4">
      <h2>Приглашение покупателя</h2>
      <form action={submit} className="grid gap-3" onSubmit={clearCopy}>
        <input type="hidden" name="operation" value="invite" />
        <label>Email сотрудника<input name="email" type="email" value={email} onChange={event => setEmail(event.target.value)} maxLength={254} required /></label>
        <button className="justify-self-start" disabled={pending || Boolean(recipient && recipient.status !== "invited")}>
          {recipient?.status === "invited" ? "Выдать новое приглашение" : "Выдать приглашение"}
        </button>
      </form>
      {result.replaceEmail && <form action={submit} className="notice grid gap-3" onSubmit={clearCopy}>
        <input type="hidden" name="operation" value="invite" />
        <input type="hidden" name="email" value={result.replaceEmail} />
        <input type="hidden" name="replace" value="true" />
        <p>Для {result.replaceEmail} уже есть действующая ссылка. После перевыпуска она перестанет работать.</p>
        <button className="justify-self-start" disabled={pending}>Подтвердить и выдать новое приглашение</button>
      </form>}
      {invitation && <div className="notice grid gap-2">
        <p>Для {invitation.email}, действует до {expiration} МСК.</p>
        <button className="justify-self-start" type="button" disabled={pending} onClick={copy}>Скопировать приглашение</button>
        {copyStatus && <p role="status">{copyStatus}</p>}
        {fallback && <label>Текст приглашения<textarea rows={4} readOnly value={fallback} /></label>}
      </div>}
    </section>}
    <section className="panel">
      <h2>Сотрудники покупателя</h2>
      {members.length === 0 ? <p>Приглашений пока нет.</p> : <ul className="divide-y divide-[#cbd0c2]">
        {members.map(member => <li key={member.id} className="flex flex-wrap justify-between gap-3 py-3">
          <div><p className="font-semibold">{member.email}</p><p>{memberStatus[member.status]}</p></div>
          {member.status === "active" && <form action={submit} onSubmit={event => {
            if (!window.confirm(`Отключить доступ для ${member.email}?`)) event.preventDefault()
            else clearCopy()
          }}>
            <input type="hidden" name="operation" value="disable-member" />
            <input type="hidden" name="member_id" value={member.id} />
            <button className="secondary" disabled={pending}>Отключить доступ</button>
          </form>}
        </li>)}
      </ul>}
    </section>
  </div>
}
