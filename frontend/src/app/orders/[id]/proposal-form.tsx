"use client"

import { useActionState } from "react"
import { decideProposal } from "../../order-actions"
import { Feedback } from "../../forms"

export function ProposalForm({ id }: { id: string }) {
  const [result, submit, pending] = useActionState(decideProposal.bind(null, id), {})
  return <form action={submit} className="mt-4 grid gap-3">
    <Feedback error={result.error} />
    <div className="flex flex-wrap gap-3">
      <button name="decision" value="accept" disabled={pending}>Принять предложение</button>
      <button name="decision" value="reject" className="secondary" disabled={pending}>Отклонить предложение</button>
    </div>
  </form>
}
