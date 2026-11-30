const { test } = require("node:test")
const assert = require("node:assert/strict")
const { readEnvironment, assertDemoSeedAllowed, sessionCookieOptions } = require("../src/config/environment.cjs")

const valid = () => ({
  DATABASE_URL: "postgres://pride:local@localhost:5432/pride",
  REDIS_URL: "redis://localhost:6379",
  JWT_SECRET: "a".repeat(64),
  COOKIE_SECRET: "b".repeat(64),
  STORE_CORS: "http://localhost:8000",
  ADMIN_CORS: "http://localhost:9000",
  AUTH_CORS: "http://localhost:9000,http://localhost:8000",
})

test("valid connection settings pass through without rewriting", () => {
  assert.deepEqual(readEnvironment(valid()), valid())
})

test("each required setting fails early when absent or blank", () => {
  for (const key of Object.keys(valid())) {
    for (const value of [undefined, "", "   "]) {
      assert.throws(() => readEnvironment({ ...valid(), [key]: value }),
        new RegExp(key))
    }
  }
})

test("connection errors name the setting without leaking credentials", () => {
  for (const key of ["DATABASE_URL", "REDIS_URL"]) {
    for (const value of ["invalid-private-value", "https://private:password@host"]) {
      assert.throws(() => readEnvironment({ ...valid(), [key]: value }), (error) => {
        assert.match(error.message, new RegExp(key))
        assert.ok(!error.message.includes(value))
        return true
      })
    }
  }
})

test("short or example secrets cannot start the application", () => {
  for (const key of ["JWT_SECRET", "COOKIE_SECRET"]) {
    for (const value of ["short", "replace-with-a-random-secret-of-at-least-32-characters"]) {
      assert.throws(() => readEnvironment({ ...valid(), [key]: value }), new RegExp(key))
    }
  }
})

test("CORS accepts origin lists and rejects wildcards, paths and credentials", () => {
  for (const key of ["STORE_CORS", "ADMIN_CORS", "AUTH_CORS"]) {
    for (const value of ["*", "http://localhost/path", "http://user:pass@localhost", "http://localhost,", "ftp://localhost"]) {
      assert.throws(() => readEnvironment({ ...valid(), [key]: value }), new RegExp(key))
    }
  }
})

test("demo seed requires opt-in and never runs in production", () => {
  assert.throws(() => assertDemoSeedAllowed({}), /SEED_DEMO/)
  assert.throws(() => assertDemoSeedAllowed({ SEED_DEMO: "false" }), /SEED_DEMO/)
  assert.throws(() => assertDemoSeedAllowed({ SEED_DEMO: "true", NODE_ENV: "production" }), /production/)
  assert.doesNotThrow(() => assertDemoSeedAllowed({ SEED_DEMO: "true", NODE_ENV: "development" }))
})

test("session security defaults remain unchanged without explicit local HTTP opt-in", () => {
  assert.equal(sessionCookieOptions(valid()), undefined)
  assert.equal(sessionCookieOptions({ ...valid(), LOCAL_HTTP: "false" }), undefined)
  assert.throws(() => sessionCookieOptions({ ...valid(), LOCAL_HTTP: "yes" }), /LOCAL_HTTP/)
})

test("local HTTP cookies work only with loopback HTTP origins", () => {
  assert.deepEqual(sessionCookieOptions({ ...valid(), LOCAL_HTTP: "true" }),
    { secure: false, sameSite: "lax" })
  for (const key of ["STORE_CORS", "ADMIN_CORS", "AUTH_CORS"]) {
    for (const value of ["http://example.com", "http://localhost.example.com", "https://example.com"]) {
      assert.throws(() => sessionCookieOptions({ ...valid(), LOCAL_HTTP: "true", [key]: value }), /LOCAL_HTTP/)
    }
  }
})
