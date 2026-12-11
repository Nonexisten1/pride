import { createHash } from "node:crypto"

export const favoritesSessionKey = (token: string) =>
  createHash("sha256").update(`favorites:${token}`).digest("hex")
