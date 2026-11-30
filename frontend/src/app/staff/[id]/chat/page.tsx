import { ChatThread } from "../../../chat/thread"
import type { ChatQuery } from "../../../chat/thread"

export default async function ManagerChat({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<ChatQuery>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  return <ChatThread company={id} query={query} />
}

