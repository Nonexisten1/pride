const { test } = require("node:test")
const assert = require("node:assert/strict")
const { randomUUID } = require("node:crypto")
const { access } = require("node:fs/promises")
const { setTimeout: delay } = require("node:timers/promises")
const { receiptPath, recordProbe, waitForProbe } = require("../src/config/event-probe.cjs")

test("probe rejects IDs that could escape the temporary directory", async () => {
  for (const id of ["../private", "", "not-a-uuid", undefined]) {
    assert.throws(() => receiptPath(id), /probe ID/)
  }
})

test("a correlated receipt confirms delivery and is removed", async () => {
  const id = randomUUID()
  await recordProbe(id)
  await recordProbe(id) // Event retries must be harmless.
  await access(receiptPath(id))
  await waitForProbe(id, 200)
  await assert.rejects(access(receiptPath(id)), { code: "ENOENT" })
})

test("another probe receipt cannot satisfy this probe", async () => {
  const other = randomUUID()
  await recordProbe(other)
  await assert.rejects(waitForProbe(randomUUID(), 30), /timed out/)
  await waitForProbe(other, 200)
})

test("probe waits for asynchronous delivery rather than requiring an existing receipt", async () => {
  const id = randomUUID()
  const waiting = waitForProbe(id, 2000)
  await delay(10)
  await recordProbe(id)
  await waiting
})
