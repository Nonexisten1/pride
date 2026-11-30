const { mkdir, readFile, writeFile, rm } = require("node:fs/promises")
const { tmpdir } = require("node:os")
const { join, dirname } = require("node:path")
const { setTimeout: delay } = require("node:timers/promises")

function receiptPath(id) {
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) {
    throw new Error("Invalid probe ID")
  }
  // shortcut: CLI and server share a local temp directory; use TTL receipts for remote checks.
  return join(tmpdir(), "pride-event-probes", id)
}

async function recordProbe(id) {
  const path = receiptPath(id)
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await writeFile(path, id, { mode: 0o600 })
}

async function waitForProbe(id, timeoutMs = 15000) {
  const path = receiptPath(id)
  const deadline = performance.now() + timeoutMs
  try {
    while (performance.now() < deadline) {
      try {
        if (await readFile(path, "utf8") === id) return
      } catch (error) {
        if (error.code !== "ENOENT") throw error
      }
      await delay(Math.min(100, Math.max(1, deadline - performance.now())))
    }
    throw new Error("Dragonfly event delivery timed out; start the local server with INFRA_PROBE_ENABLED=true")
  } finally {
    await rm(path, { force: true })
  }
}

module.exports = { receiptPath, recordProbe, waitForProbe }
