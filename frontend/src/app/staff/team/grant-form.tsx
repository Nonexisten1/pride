"use client"

import { useActionState, useState } from "react"
import { Feedback } from "../../forms"
import { grantManager } from "./actions"

export function GrantForm() {
  const [result, submit, pending] = useActionState(grantManager, {})
  const [email, setEmail] = useState("")
  return <form action={submit} className="panel mb-6 grid max-w-xl gap-4">
    <h2>Выдать роль менеджера</h2>
    <label>Email существующего сотрудника Medusa
      <input type="email" autoComplete="off" name="email" maxLength={254} value={email}
        onChange={event => setEmail(event.target.value)} required />
    </label>
    <Feedback error={result.error} />
    <button className="justify-self-start" disabled={pending}>{pending ? "Сохраняем…" : "Выдать роль менеджера"}</button>
  </form>
}

