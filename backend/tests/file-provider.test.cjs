require("ts-node/register/transpile-only")

const assert = require("node:assert/strict")
const { test } = require("node:test")

test("Medusa uses the public upload URL when configured and falls back locally", (t) => {
  const configPath = require.resolve("../medusa-config.ts")
  const originalEnvironment = process.env
  t.after(() => {
    process.env = originalEnvironment
    delete require.cache[configPath]
  })
  process.env = {
    ...originalEnvironment,
    DATABASE_URL: "postgres://pride:local@localhost:5432/pride",
    REDIS_URL: "redis://localhost:6379",
    JWT_SECRET: "a".repeat(64),
    COOKIE_SECRET: "b".repeat(64),
    STORE_CORS: "http://localhost:3000",
    ADMIN_CORS: "http://localhost:9000",
    AUTH_CORS: "http://localhost:9000,http://localhost:3000",
    MEDUSA_FILE_BASE_URL: "https://api.example.test/static",
  }
  const config = require(configPath)
  const provider = config.modules.file.options.providers[0]
  assert.equal(provider.resolve, "@medusajs/medusa/file-local")
  assert.equal(provider.options?.backend_url, "https://api.example.test/static")

  delete process.env.MEDUSA_FILE_BASE_URL
  delete require.cache[configPath]
  assert.equal(require(configPath).modules.file.options.providers[0].options?.backend_url, undefined)
})
