import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, ModulesSdkUtils } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { customerCompany, actor, admission, checkLock, invalid, locked, parse, staffAuthorEmails } from "./admission"
import { managerForApprovedCompany, orderNoticeText } from "./order-requests"

import { portalDb } from "./portal-db"
import { privateRoot, saveAttachmentBatch, loadPrivateFile, type AttachmentSet } from "./private-files"
import { createHash } from "node:crypto"
import { isDocx, docxContentType, isXlsx, xlsxContentType } from "./chat-xlsx"

const orderId = z.string().min(1).max(100)
const messageText = z.string().trim().max(2000).refine(value => !/[\u0000\uD800-\uDFFF]/u.test(value))
const messageSchema = z.object({
  request_id: z.string().uuid(),
  copy_to: z.array(z.string().max(100)).min(1).max(100).optional(),
  order_id: orderId.optional(),
  text: messageText.refine(value => value.length > 0),
}).strict()
const maxAttachmentBytes = Number(process.env.CHAT_FILE_BYTES ?? 10 * 1024 * 1024)
const maxImageSide = 4096
export const fileSchema = z.object({
  filename: z.string().trim().max(160).regex(/^[^/\\:\p{C}]+\.(?:pdf|jpe?g|png|xlsx|docx)$/iu),
  content_base64: z.string().min(1).max(Math.ceil(maxAttachmentBytes / 3) * 4),
}).strict()
const attachmentSchema = messageSchema.extend({ text: messageText.default(""),
  files: z.array(fileSchema).min(1).max(Number(process.env.CHAT_FILE_COUNT ?? 5)),
})
const downloadSchema = z.object({ index: z.coerce.number().int().nonnegative().default(0), message_id: z.string().min(1).max(100) }).strict()
const listSchema = z.object({
  order_id: orderId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict()

export async function chatParticipant(req: MedusaRequest, staff: boolean) {
  if (staff) {
    const companyId = req.params.id
    const manager = await managerForApprovedCompany(req, companyId)
    return { company_id: companyId, actor_id: manager.user_id, sender_type: "manager" as const }
  }
  const company = await customerCompany(req)
  return { company_id: company.id, actor_id: actor(req).actor_id, sender_type: "customer" as const }
}

export async function checkOrder(req: MedusaRequest, companyId: string, id?: string) {
  if (!id) return
  const [order] = await admission(req.scope).listOrderRequests({ id, company_id: companyId }, { take: 1 })
  if (!order) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order not found")
}

type FeedRow = {
  id: string
  kind: "text" | "attachment" | "status" | "documents_sent"
  order_id: string | null
  actor_id: string | null
  sender_type: "customer" | "manager" | "system"
  text: string | null
  created_at: Date
  status: Parameters<typeof orderNoticeText>[1]
  private_files?: AttachmentSet | null
  attachment_name: string | null
  attachment_size: number | null
}

export function attachmentContentType(filename: string) {
  switch (filename.slice(filename.lastIndexOf(".") + 1).toLowerCase()) {
    case "pdf": return "application/pdf"
    case "jpg":
    case "jpeg": return "image/jpeg"
    case "png": return "image/png"
    case "docx": return docxContentType
    case "xlsx": return xlsxContentType
  }
}

function attachmentMetadata(filename: string | null, size: number | null) {
  if (!filename || size === null) return {}
  return { attachment: { filename, size, content_type: attachmentContentType(filename) } }
}

export async function listChat(req: MedusaRequest, staff: boolean) {
  const participant = await chatParticipant(req, staff)
  const { limit, offset, order_id } = parse(listSchema, req.query)
  await checkOrder(req, participant.company_id, order_id)
  const db = req.scope.resolve<ReturnType<typeof ModulesSdkUtils.createPgConnection>>(ContainerRegistrationKeys.PG_CONNECTION)
  const { rows } = await db.raw<{ rows: FeedRow[] }>(`
    SELECT f.id, f.kind, f.order_id, f.actor_id, f.sender_type, f.text, f.created_at, f.status,
      m.private_files, f.attachment_name, f.attachment_size, f.actor_id is distinct from ? and r.message_id is null as unread
    FROM portal_chat_feed f LEFT JOIN portal_chat_message m ON m.id=f.id LEFT JOIN portal_chat_read r ON r.message_id=f.id AND r.actor_id=?
    WHERE f.company_id=? AND (?::text IS NULL OR f.order_id=?)
    ORDER BY f.created_at DESC, f.id DESC
    LIMIT ? OFFSET ?
  `, [participant.actor_id, participant.actor_id, participant.company_id, order_id ?? null, order_id ?? null, limit + 1, offset])

  const page = rows.slice(0, limit)
  const authors = staff ? await staffAuthorEmails(req, page.filter(row => row.sender_type !== "customer").map(row => row.actor_id)) : undefined
  const recipients = staff ? await db.raw(`select owner_id,email,actor_id=coalesce(
    (select author_id from portal_order_request where id=? and company_id=?),
    (select actor_id from portal_chat_message where company_id=? and order_id is null and sender_type='customer'
      and deleted_at is null and ?::text is null order by created_at desc limit 1)) suggested
    from portal_chat_audience where company_id=? order by email`,
  [order_id ?? null,participant.company_id,participant.company_id,order_id ?? null,participant.company_id]) : undefined
  const copies = staff ? await db("portal_chat_delivery as d").join("portal_invitation_outbox as o", "d.delivery_id", "o.id")
    .whereNotNull("d.copy_request").whereIn("d.message_id", page.map(row => row.id))
    .select("d.message_id", "o.email", "o.status", "o.created_at").orderBy("o.created_at", "desc") : []
  return { ...(recipients && { recipients: recipients.rows }), messages: page.map(({ attachment_name, attachment_size, private_files, ...row }) => ({
    ...(private_files && { attachments: private_files.items.map(({ filename, size }) => ({ filename, size, content_type: attachmentContentType(filename) })) }),
    ...(staff && row.sender_type === "manager" && { can_copy: row.actor_id === participant.actor_id,
      copies: copies.filter(item => item.message_id === row.id) }),
    ...row, text: row.text ?? orderNoticeText(row.order_id!, row.status),
    ...(authors && row.sender_type !== "customer" && row.actor_id && { author_email: authors.get(row.actor_id) }),
    ...attachmentMetadata(attachment_name, attachment_size),
  })), limit, offset, has_more: rows.length > limit }
}

function allowedImageSize(width: number, height: number) {
  return width > 0 && width <= maxImageSide && height > 0 && height <= maxImageSide
}

const pngSignatureAndHeader = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex")
const jpegSofMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

function isBoundedPng(bytes: Buffer) {
  if (bytes.length < 45 || !bytes.subarray(0, 16).equals(pngSignatureAndHeader) ||
      !allowedImageSize(bytes.readUInt32BE(16), bytes.readUInt32BE(20))) return false

  let hasImageData = false
  for (let offset = 33; offset + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(offset)
    const end = offset + 12 + size
    if (end > bytes.length) return false
    const type = bytes.toString("latin1", offset + 4, offset + 8)
    if (type === "IEND") return hasImageData && size === 0 && end === bytes.length
    if (type === "IDAT" && size > 0) hasImageData = true
    offset = end
  }
  return false
}

function isBoundedJpeg(bytes: Buffer) {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return false

  let hasFrame = false
  for (let offset = 2; offset < bytes.length - 2;) {
    if (bytes[offset++] !== 0xff) return false
    while (bytes[offset] === 0xff) offset++
    const marker = bytes[offset++]
    if (offset + 2 > bytes.length - 2 || marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd9)) return false
    const size = bytes.readUInt16BE(offset)
    const end = offset + size
    if (size < 2 || end > bytes.length - 2) return false
    if (jpegSofMarkers.has(marker)) {
      if (size < 11 || size !== 8 + 3 * bytes[offset + 7] ||
          !allowedImageSize(bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3))) return false
      hasFrame = true
    }
    if (marker === 0xda) {
      return hasFrame && size >= 8 && size === 6 + 2 * bytes[offset + 2] && end < bytes.length - 2
    }
    offset = end
  }
  return false
}

// shortcut: check file structure and dimensions without decoding or scanning, revisit for inline previews or production uploads.
export async function matchesAttachmentType(bytes: Buffer, type: ReturnType<typeof attachmentContentType>) {
  if (type === docxContentType) return isDocx(bytes)
  if (type === xlsxContentType) return isXlsx(bytes)
  if (type === "image/png") return isBoundedPng(bytes)
  if (type === "image/jpeg") return isBoundedJpeg(bytes)
  return type === "application/pdf" && /^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(bytes.subarray(0, 10).toString("latin1")) &&
    /%%EOF[\t\n\f\r ]*$/.test(bytes.subarray(-1024).toString("latin1"))
}

export async function readAttachment(body: unknown) {
  if (body && typeof body === "object" && "filename" in body && !("files" in body)) {
    const { filename, content_base64, ...message } = body as Record<string, unknown>
    body = { ...message, files: [{ filename, content_base64 }] }
  }
  const { files, ...message } = parse(attachmentSchema, body)
  const verified: { filename: string; bytes: Buffer; sha256: string }[] = []
  for (const { filename, content_base64 } of files) {
    const bytes = Buffer.from(content_base64, "base64")
    if (bytes.length > maxAttachmentBytes || bytes.toString("base64") !== content_base64 ||
        !(await matchesAttachmentType(bytes, attachmentContentType(filename)))) throw invalid("Invalid attachment")
    verified.push({ filename, bytes, sha256: createHash("sha256").update(bytes).digest("hex") })
  }
  return { ...message, files: verified }
}

export function sameRecipients(saved: object | null | undefined, requested: string[] = []) {
  const ids = new Set(Object.keys(saved ?? {}))
  return ids.size === requested.length && requested.every(id => ids.delete(id))
}

export async function sendChat(req: MedusaRequest, staff: boolean, withAttachment = false) {
  const participant = await chatParticipant(req, staff)
  const input = withAttachment ? await readAttachment(req.body) : { ...parse(messageSchema, req.body), files: [] }
  const attachment_name = input.files[0]?.filename ?? null
  const attachment_size = input.files[0]?.bytes.length ?? null
  const order_id = input.order_id ?? null
  return locked(req.scope, `company:${participant.company_id}`, async signal => {
    const current = await chatParticipant(req, staff)
    if (current.company_id !== participant.company_id || current.actor_id !== participant.actor_id) {
      throw new MedusaError(MedusaError.Types.FORBIDDEN, "Chat participant changed")
    }
    const service = admission(req.scope)
    if (input.copy_to) {
      if (!staff) throw invalid("Only managers can send copies")
      const buyers = await portalDb(req.scope)("portal_chat_audience").where({ company_id: participant.company_id })
        .whereIn("owner_id", input.copy_to)
      if (buyers.length !== input.copy_to.length) throw invalid("Invalid recipients")
    }
    const identity = { ...participant, request_id: input.request_id }
    const [existing] = await service.listChatMessages(identity, { take: 1 })
    const previous = (existing?.private_files as AttachmentSet | null)?.items
    const sameFiles = previous ? previous.length === input.files.length && previous.every((item, index) =>
      item.filename === input.files[index].filename && item.sha256 === input.files[index].sha256) :
      input.files.length <= 1 && existing?.attachment_data === (input.files[0]?.bytes.toString("base64") ?? null)
    if (existing && (!sameRecipients(existing.copy_to, input.copy_to) || existing.text !== input.text || existing.order_id !== order_id ||
      existing.attachment_name !== attachment_name || !sameFiles)) {
      throw new MedusaError(MedusaError.Types.CONFLICT, "Message request ID already used")
    }
    if (!existing) await checkOrder(req, participant.company_id, input.order_id)
    checkLock(signal)
    const private_files = !existing && input.files.length ? await locked(req.scope, "private-files", async fileSignal => {
      return saveAttachmentBatch(await privateRoot(), input.files, () => checkLock(fileSignal))
    }) : null
    checkLock(signal)
    const saved = existing ?? await service.createChatMessages({ ...identity, order_id, text: input.text,
      ...(input.copy_to && { copy_to: Object.fromEntries(input.copy_to.map(id => [id, true])) }),
      attachment_name, attachment_size, attachment_data: null, private_files })
    const { id, actor_id, sender_type, text, created_at } = saved
    return { created: !existing, message: {
      id, order_id, actor_id, sender_type, text, created_at, kind: attachment_name ? "attachment" : "text", status: null,
      ...attachmentMetadata(attachment_name, attachment_size),
    } }
  })
}

export async function downloadChatAttachment(req: MedusaRequest, res: MedusaResponse, staff: boolean) {
  res.setHeader("Cache-Control", "no-store")
  const participant = await chatParticipant(req, staff)
  const { message_id, index } = parse(downloadSchema, req.query)
  const [message] = await admission(req.scope).listChatMessages({ id: message_id, company_id: participant.company_id },
    { take: 1, select: ["attachment_name", "attachment_data", "private_files"] })
  if (message && !staff && await portalDb(req.scope)("portal_obsolete_attachment")
    .where({ message_id, attachment_index: index }).first()) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Attachment not found")
  }
  const stored = (message?.private_files as AttachmentSet | null)?.items[index]
  const name = stored?.filename ?? (index === 0 ? message?.attachment_name : null)
  const contentType = name && attachmentContentType(name)
  if (!contentType || !name || (!stored && !message?.attachment_data)) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Attachment not found")
  }
  const filename = encodeURIComponent(name).replace(/['()*]/g,
    char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  res.setHeader("Content-Disposition", `attachment; filename="attachment.${contentType === docxContentType ? "docx" : contentType === xlsxContentType ? "xlsx" : contentType.split("/")[1]}"; filename*=UTF-8''${filename}`)
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.type(contentType).send(stored ? await loadPrivateFile(await privateRoot(), stored) : Buffer.from(message.attachment_data!, "base64"))
}
