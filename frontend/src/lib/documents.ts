export function suggest(filename: string, categories: string[]) {
  const words = filename.toLowerCase().replaceAll("ё", "е").split(/[^а-я]+/u).filter(Boolean)
  const candidates = new Set<string>()
  for (const [index, word] of words.entries()) {
    if (word === "счет") {
      candidates.add(words[index + 1] === "фактура" ? "Счёт-фактура" : "Счёт на оплату")
      continue
    }
    for (const category of categories.slice(2, -1)) {
      const tokens = category.toLowerCase().split(" ")
      if (tokens.every((token, offset) => words[index + offset] === token)) candidates.add(category)
    }
  }
  return candidates.size === 1 ? [...candidates][0] : ""
}

export type Action = 'create' | 'replace' | 'edit' | 'cancel' | 'resend'
export type Source = { message_id: string; attachment_index: number }
export type Target = { id?: string; source?: Source; order?: string }
export const documentApi = (company?: string) => company ? `/admin/portal/companies/${company}/documents` : '/portal/documents'

export function command(action: Action, data: FormData, { id, source, order }: Target) {
  const selected = data.getAll('recipient')
  const metadata = { category: data.get('category'), number: data.get('number') || null,
    comment: data.get('comment') || null, document_date: data.get('document_date') || null }
  switch (action) {
    case 'cancel': return { action, id }
    case 'edit': return { action, id, metadata }
    case 'replace': return { action, id, selected: selected.length ? selected : undefined }
    case 'resend': return { action, id, selected }
    case 'create': return { action, order_id: order, source, selected, metadata, manual: data.has('manual') }
  }
}

export async function saveBatch(data: FormData, send: (part: FormData) => Promise<string | null>) {
  const files = data.getAll('file')
  if (!files.length || files.length > 10) throw new RangeError('Выберите от 1 до 10 документов.')
  const results: string[] = []
  for (const file of files) {
    if (!(file instanceof File)) throw new TypeError('Ожидается файл.')
    const part = new FormData()
    data.forEach((value, key) => { if (key !== 'file') part.append(key, value) })
    part.set('file', file)
    results.push(`${file.name}: ${await send(part) ?? 'Сохранено'}`)
  }
  return results
}
