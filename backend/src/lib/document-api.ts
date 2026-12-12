import { unlink } from "node:fs/promises"
import { join } from "node:path"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { admission, invalid, parse, staffAuthorEmails } from "./admission"
import { attachmentContentType, chatParticipant, checkOrder, fileSchema, matchesAttachmentType } from "./company-chat"
import { categories } from "./document-policy"
import { changeDocument, createDocument, documentFile, listDocuments } from "./documents"
import { portalDb } from "./portal-db"
import { loadPrivateFile, privateRoot, savePrivateFile, type AttachmentSet, type StoredAttachment } from "./private-files"

const identifier = z.string().min(1).max(100)
const selected = z.array(identifier).min(1).max(100)
const metadata = z.object({ category: z.enum(categories), number: z.string().trim().max(100).nullish(),
  document_date: z.string().date().nullish(), comment: z.string().trim().max(2000).nullish() }).strict()
const maxBytes = Number(process.env.DOCUMENT_FILE_BYTES ?? 15 * 1024 ** 2)
const upload = fileSchema.extend({ content_base64: z.string().min(1).max(Math.ceil(maxBytes / 3) * 4) })
const source = z.object({ message_id: identifier, attachment_index: z.number().int().nonnegative() }).strict()
const create = z.object({ action: z.literal("create"), metadata, selected, order_id: identifier.optional(), manual: z.boolean().optional() }).strict()
const target = z.object({ id: z.string().uuid() }).strict()
export const documentCommand = z.union([
  create.extend({ source }), create.extend({ upload }),
  target.extend({ action: z.literal("edit"), metadata }), target.extend({ action: z.literal("cancel") }),
  target.extend({ action: z.literal("replace"), upload, selected: selected.optional() }),
  target.extend({ action: z.literal("resend"), selected }),
])
const filters = z.object({ order_id: identifier.optional(), category: z.enum(categories).optional(),
  date: z.string().date().optional(), offset: z.coerce.number().int().nonnegative().optional() }).strict()
const download = target.extend({ version: z.coerce.number().int().positive() })

export async function getDocuments(req: MedusaRequest, res: MedusaResponse, staff: boolean) {
  const { company_id } = await chatParticipant(req, staff)
  const db = portalDb(req.scope)
  if (!("id" in req.query)) {
    const page = await listDocuments(db, company_id, staff, parse(filters, req.query))
    if (!staff) return res.json({ categories, ...page })
    const ids = page.documents.flatMap(doc => [...(doc.changes ?? []), ...(doc.deliveries ?? [])].map(row => row.actor_id))
    return res.json({ categories, ...page, authors: Object.fromEntries(await staffAuthorEmails(req, ids)) })
  }
  const { id, version } = parse(download, req.query)
  const file = await documentFile(db, company_id, staff, id, version)
  if (!file) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Document not found")
  const bytes = await loadPrivateFile(await privateRoot(), file)
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.filename).replaceAll("'", "%27")}`)
  res.setHeader("X-Content-Type-Options", "nosniff")
  return res.type(attachmentContentType(file.filename) || "application/octet-stream").send(bytes)
}

type Database = ReturnType<typeof portalDb>
export async function persistUpload<T>(db: Database, root: string, input: z.infer<typeof upload>,
  write: (tx: Database, file: StoredAttachment) => Promise<T>) {
  const { filename, content_base64 } = input
  const bytes = Buffer.from(content_base64, "base64")
  if (!(bytes.length <= maxBytes) || bytes.toString("base64") !== content_base64 ||
    !await matchesAttachmentType(bytes, attachmentContentType(filename))) throw invalid("Invalid document")
  return db.transaction(async tx => {
    const file = { filename, ...await savePrivateFile(root, bytes) }
    try {
      return await write(tx, file)
    } catch (error) {
      // A failure after the callback returns could mean COMMIT succeeded. Only clean up here.
      await unlink(join(root, file.key))
      throw error
    }
  })
}

async function fromChat(req: MedusaRequest, company_id: string, input: z.infer<typeof source>) {
  const [message] = await admission(req.scope).listChatMessages({ id: input.message_id, company_id }, { take: 1 })
  const file = (message?.private_files as AttachmentSet | null)?.items[input.attachment_index]
  if (!file) throw invalid("Attachment not found")
  await loadPrivateFile(await privateRoot(), file)
  return file
}

export async function postDocument(req: MedusaRequest) {
  const actor = await chatParticipant(req, true)
  const input = parse(documentCommand, req.body)
  const db = portalDb(req.scope)
  if (input.action === "create") {
    await checkOrder(req, actor.company_id, input.order_id)
    const create = (tx: Database, file: StoredAttachment) => createDocument(tx, actor, { ...input, file })
    if ("source" in input) {
      const file = await fromChat(req, actor.company_id, input.source)
      return { id: await db.transaction(tx => create(tx, file)) }
    }
    return { id: await persistUpload(db, await privateRoot(), input.upload, create) }
  }
  if (input.action === "replace") {
    await persistUpload(db, await privateRoot(), input.upload, (tx, file) => changeDocument(tx, actor, input.id, { ...input, file }))
  } else {
    await db.transaction(tx => changeDocument(tx, actor, input.id, input))
  }
  return { id: input.id }
}
