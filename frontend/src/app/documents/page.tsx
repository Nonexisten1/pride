import { Documents } from "./list"
import type { Query } from "./list"

export default async function BuyerDocuments({ searchParams }: { searchParams: Promise<Query> }) {
  return <Documents query={await searchParams} />
}
