import { Notifications } from "../../notifications"

export default async function Page({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  return <Notifications staff={true} saved={(await searchParams).saved} />
}
