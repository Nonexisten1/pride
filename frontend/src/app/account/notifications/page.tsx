import { Notifications } from "../../notifications"

export default async function Page({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  return <Notifications staff={false} saved={(await searchParams).saved} />
}
