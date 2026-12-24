import { ChatThread } from "./thread"
import type { ChatQuery } from "./thread"

import "./buyer-messages.css"

export default async function BuyerChat({ searchParams }: { searchParams: Promise<ChatQuery> }) {
  return <div className="buyer-messages"><ChatThread query={await searchParams} /></div>
}

