const apiPath = /^\/(?:admin|auth|portal)\/[a-zA-Z0-9_/-]+$/

export function portalUrl(path: string, medusaUrl: string) {
  const pathname = path.split("?", 1)[0]
  if (!apiPath.test(pathname)) throw new TypeError("Invalid Medusa API path")

  const target = new URL(medusaUrl)
  target.pathname = pathname
  target.search = path.slice(pathname.length)
  target.hash = ""
  return target
}
