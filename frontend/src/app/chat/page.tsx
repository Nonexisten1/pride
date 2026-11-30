import { ChatThread } from "./thread"
import type { ChatQuery } from "./thread"

export default async function BuyerChat({ searchParams }: { searchParams: Promise<ChatQuery> }) {
  return <ChatThread query={await searchParams} />
}

