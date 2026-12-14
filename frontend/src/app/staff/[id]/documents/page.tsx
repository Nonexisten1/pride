import { Documents } from "../../../documents/list"
import type { Query } from "../../../documents/list"

export default async function ManagerDocuments({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<Query>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  return <Documents company={id} query={query} />
}
