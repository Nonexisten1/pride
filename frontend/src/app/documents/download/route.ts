import { documentApi } from "../../../lib/documents"
import { chatAttachmentTypes, chatCompanyId } from "../../../lib/chat"
import { portalResponse, PortalError, session } from "../../../lib/portal"

const types = new Set(chatAttachmentTypes)
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams
  const company = query.get("company_id") ?? undefined
  const id = query.get("id")
  const version = query.get("version")
  if (!id || !/^[0-9a-f-]{36}$/i.test(id) || !version || !/^[1-9]\d*$/.test(version) ||
    company !== undefined && !chatCompanyId.test(company)) return new Response(null, { status: 400, headers })
  const token = await session(company ? "user" : "customer")
  if (!token) return new Response(null, { status: 401, headers })
  try {
    const file = await portalResponse(`${documentApi(company)}?${new URLSearchParams({ id, version })}`, { token })
    const contentType = file.headers.get("content-type")
    const disposition = file.headers.get("content-disposition")
    if (!contentType || !types.has(contentType) || !disposition?.startsWith("attachment;")) {
      await file.body?.cancel()
      return new Response(null, { status: 502, headers })
    }
    return new Response(file.body, {
      headers: { ...headers, "Content-Type": contentType, "Content-Disposition": disposition },
    })
  } catch (error) {
    const status = error instanceof PortalError && [401, 403, 404].includes(error.status) ? error.status : 502
    return new Response(null, { status, headers })
  }
}
