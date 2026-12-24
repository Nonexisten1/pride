export function photoUrl(thumbnail?: string | null) {
  if (!thumbnail) return null
  try {
    const url = new URL(thumbnail)
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {
    return null
  }
  return null
}
