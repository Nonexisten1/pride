import { createHash } from "node:crypto"

export function orderDraftKey(token: string) {
  return "pride-draft:" + createHash("sha256").update(token).digest("hex")
}
