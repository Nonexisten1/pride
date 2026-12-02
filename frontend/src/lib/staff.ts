import "server-only"
import { portal, PortalError } from "./portal"

type StaffMember = { user_id: string; role: "administrator" | "manager" }
type StaffUser = { id: string; email: string; first_name?: string; last_name?: string }

export async function staffDirectory(token: string, checkAccessOnly = false) {
  const limit = checkAccessOnly ? 1 : 100
  const staff: StaffMember[] = []
  try {
    for (let offset = 0; offset <= 100000; offset += limit) {
      const page = await portal<{ staff: StaffMember[]; count: number }>(
        `/admin/portal/staff?limit=${limit}&offset=${offset}`, { token },
      )
      staff.push(...page.staff)
      if (checkAccessOnly || !page.staff.length || offset + limit >= (page.count ?? page.staff.length)) break
    }
  } catch (error) {
    if (error instanceof PortalError && error.status === 403) return null
    throw error
  }
  return staff
}

export async function staffEmails(token: string, staff: Pick<StaffMember, "user_id">[], withNames = false) {
  const emails = new Map<string, string>()
  for (let offset = 0; offset < staff.length; offset += 100) {
    const batch = staff.slice(offset, offset + 100)
    const query = new URLSearchParams({ limit: String(batch.length), fields: withNames ? "id,email,first_name,last_name" : "id,email" })
    for (const member of batch) query.append("id[]", member.user_id)
    const { users } = await portal<{ users: StaffUser[] }>(`/admin/users?${query}`, { token })
    for (const user of users) {
      const name = withNames && [user.first_name, user.last_name].filter(Boolean).join(" ")
      emails.set(user.id, name ? `${name} (${user.email})` : user.email)
    }
  }
  return emails
}

