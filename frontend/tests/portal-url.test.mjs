import assert from "node:assert/strict"
import { test } from "node:test"
import { portalUrl } from "../src/lib/portal-url.ts"

const medusa = "http://medusa:9000"

test("builds a Medusa URL from an API path and its query", () => {
  const url = portalUrl("/admin/portal/companies/pco_a1/chat?message_id=pcm_a1", medusa)
  assert.equal(url.origin, medusa)
  assert.equal(url.pathname, "/admin/portal/companies/pco_a1/chat")
  assert.equal(url.searchParams.get("message_id"), "pcm_a1")
})

for (const path of [
  "https://example.invalid/portal/me",
  "//example.invalid/portal/me",
  "/portal/../admin/users",
  "/portal/%2e%2e/admin/users",
  "/portal/one\\two",
  "/health",
]) {
  test(`rejects an invalid Medusa API path: ${path}`, () => {
    assert.throws(() => portalUrl(path, medusa), TypeError)
  })
}
