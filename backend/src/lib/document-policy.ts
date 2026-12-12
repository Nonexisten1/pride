import { createTransport } from "nodemailer"

export const categories = ["Счёт на оплату", "Счёт-фактура", "УПД", "Товарная накладная",
  "Транспортная накладная", "Акт", "Договор", "Спецификация", "Коммерческое предложение",
  "Сертификат", "Другое"] as const

type FilePart = { filename: string; content: Buffer }
type Letter = { from: string; to: string; subject: string; text: string; html?: string }

export async function prepareLetters(body: Letter, files: FilePart[], limit: number) {
  const encoder = createTransport({ streamTransport: true, buffer: true, newline: "windows" })
  async function encode(attachments: FilePart[]) {
    const { message } = await encoder.sendMail({ ...body, attachments })
    if (!Buffer.isBuffer(message)) throw new Error("Expected buffered mail")
    return message
  }
  const letters: Buffer[] = []
  let group: FilePart[] = []
  let accepted: Buffer | undefined
  for (const file of files) {
    const attachments = [...group, file]
    const candidate = await encode(attachments)
    if (candidate.length <= limit) {
      group = attachments
      accepted = candidate
      continue
    }
    if (accepted) letters.push(accepted)
    group = [file]
    const single = accepted ? await encode(group) : candidate
    if (!(single.length <= limit)) {
      throw Object.assign(new Error("Encoded document exceeds mail limit"), { code: "EMAILSIZE" })
    }
    accepted = single
  }
  if (accepted) letters.push(accepted)
  return letters
}

type DocumentState = { version: number; cancelled: boolean }
type Audience = { active: string[]; previous: string[]; selected: string[] }
export type DocumentAction = "edit" | "replace" | "cancel" | "resend"

export function canDownload(doc: DocumentState, version: number, staff: boolean) {
  return version > 0 && version <= doc.version && (staff || (!doc.cancelled && doc.version === version))
}

export function planChange(doc: DocumentState, action: DocumentAction, audience: Audience) {
  if (doc.cancelled) throw new Error("Document already cancelled")
  const active = new Set(audience.active)
  const recipients = new Set<string>()
  if (action === "replace" || action === "cancel") {
    for (const id of audience.previous) if (active.has(id)) recipients.add(id)
  }
  if (action === "replace" || action === "resend") {
    for (const id of audience.selected) {
      if (!active.has(id)) throw new Error("Invalid document recipient")
      recipients.add(id)
    }
    if (!recipients.size) throw new Error("Choose a recipient")
  }
  return {
    version: action === "replace" ? doc.version + 1 : doc.version,
    cancelled: action === "cancel",
    recipients: [...recipients],
  }
}
