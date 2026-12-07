import { createHash } from "node:crypto"

export function orderDraftKey(memberId: string) {
  return "pride-member-draft:" + createHash("sha256").update(memberId).digest("hex")
}

export function orderDraftKeys(memberId: string, token: string) {
  return {
    storageKey: orderDraftKey(memberId),
    legacyKey: "pride-draft:" + createHash("sha256").update(token).digest("hex"),
  }
}
