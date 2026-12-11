import type { ReactNode } from "react"
import { moscowDate, rub } from "../../lib/orders"
import type { Order, OrderLine, OrderMessage } from "../../lib/orders"

function Lines({ items }: { items: OrderLine[] }) {
  return <ul className="divide-y divide-[#cbd0c2]">
    {items.map(line => <li key={line.variant_id} className="flex flex-wrap justify-between gap-2 py-3">
      <span>{line.product_title} · {line.variant_title}</span>
      <span>Коробок: {line.quantity} · {rub(line.unit_amount_kopecks)} за коробку</span>
    </li>)}
  </ul>
}

export function OrderDetails({ order, messages, proposalControls }: {
  order: Order; messages: OrderMessage[]; proposalControls?: ReactNode
}) {
  const proposal = order.proposal
  return <div className="grid gap-5">
      <section className="panel">
        <h2>{order.status_label}</h2>
        <Lines items={order.effective_items} />
        <p className="mt-3 font-semibold">Итого {rub(order.effective_total_kopecks)}</p>
      </section>
      {proposal && <section className="panel">
        <h2>Предложение менеджера</h2>
        <p className="mb-2">{{
          pending: "Дополнительные позиции ожидают согласования.",
          accepted: "Дополнительные позиции приняты и включены в итог.",
          rejected: "Дополнительные позиции отклонены.",
        }[proposal.status]}</p>
        <Lines items={proposal.items} />
        <p className="mt-3 font-semibold">Стоимость дополнений {rub(proposal.total_kopecks)}</p>
        {proposalControls}
      </section>}
      <section className="panel">
        <h2>История заявки</h2>
        {messages.length ? <ol className="divide-y divide-[#cbd0c2]">
          {messages.map(message => <li key={message.id} className="py-3">
            <time className="text-sm" dateTime={message.created_at}>{moscowDate(message.created_at)}</time>
            {message.author_email && <p className="text-sm">{message.author_email}</p>}
            <p>{message.text}</p>
          </li>)}
        </ol> : <p>Менеджер ещё не обновлял заявку.</p>}
      </section>
    </div>
}
