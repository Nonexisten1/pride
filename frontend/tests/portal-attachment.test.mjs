import assert from "node:assert/strict"
import { mock, spyOn, test } from "bun:test"

mock.module("server-only", () => ({}))
mock.module("next/headers", () => ({
  cookies: async () => ({
    get: (name) => name === "pride_customer" ? { value: "fixture-token" } : undefined,
  }),
}))

const { GET } = await import("../src/app/chat/attachments/route")

test("downloads the requested attachment from Medusa with the buyer session", async () => {
  const fetchMock = spyOn(globalThis, "fetch").mockResolvedValue(new Response("fixture PDF", {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="fixture.pdf"',
    },
  }))

  try {
    const response = await GET(new Request("http://frontend.test/chat/attachments?message_id=pcm_a1"))
    assert.equal(response.status, 200)
    assert.equal(await response.text(), "fixture PDF")
    assert.equal(fetchMock.mock.calls.length, 1)

    const [[target, options]] = fetchMock.mock.calls
    assert.equal(target.origin, new URL(process.env.MEDUSA_URL ?? "http://127.0.0.1:9000").origin)
    assert.equal(target.pathname, "/portal/chat/attachments")
    assert.equal(target.searchParams.get("message_id"), "pcm_a1")
    assert.equal(options.headers.Authorization, "Bearer fixture-token")
    assert.equal(options.redirect, "error")
  } finally {
    fetchMock.mockRestore()
  }
})
