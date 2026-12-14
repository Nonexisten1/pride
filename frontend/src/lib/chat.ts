export type ChatMessage = {
  unread?: boolean
  can_copy?: boolean
  copies?: { email: string; status: string; created_at: string }[]
  author_email?: string
  id: string
  order_id: string | null
  sender_type: "customer" | "manager" | "system"
  text: string
  created_at: string
  attachments?: { filename: string; size: number; content_type: string }[]
  attachment?: { filename: string; size: number; content_type: string }
}

export const chatCompanyId = /^pco_[a-z0-9]+$/i
export const chatOrderId = /^por_[a-z0-9]+$/i
export const chatApi = (company?: string) => company ? `/admin/portal/companies/${company}/chat` : "/portal/chat"

export const chatAttachmentTypes = ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/pdf", "image/jpeg", "image/png",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"]

export function chatAttachmentError(files: File[]) {
  if (files.length > 5) return "Выберите не больше пяти файлов."
  return files.map(validateFile).find(Boolean)
}

function validateFile(file: File) {
  if (file.size === 0) return "Выбран пустой файл."
  if (file.size > 10 * 1024 * 1024 || !/\.(pdf|jpe?g|png|xlsx|docx)$/i.test(file.name)) {
    return "Можно прикрепить PDF, JPEG, PNG, XLSX или DOCX размером до 10 МиБ."
  }
}

export function visibleReceipts(entries: IntersectionObserverEntry[], visibility: DocumentVisibilityState) {
  if (visibility !== "visible") return []
  return entries.flatMap(({ target, isIntersecting, intersectionRatio }) => {
    const id = (target as HTMLElement).dataset.unread
    return isIntersecting && intersectionRatio > 0 && id ? [id] : []
  })
}

export type Recipient = { owner_id: string; email: string; suggested: boolean }
