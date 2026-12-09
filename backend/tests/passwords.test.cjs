const assert = require("node:assert/strict")
const { test } = require("node:test")
const { Modules } = require("@medusajs/framework/utils")
require("ts-node/register/transpile-only")
const { changePassword, resetRecipient, checkPasswordSession, resetPasswordBody } = require("../src/lib/passwords.ts")

const password = "A-password-for-tests"
const context = { actor_type: "user", actor_id: "staff", auth_identity_id: "identity", app_metadata: {} }
function fixture(role = "manager") {
  const writes = []
  const auth = {
    async listProviderIdentities(filter) {
      return filter.entity_id === "staff@example.test" || filter.auth_identity_id === "identity"
        ? [{ entity_id: "staff@example.test", auth_identity_id: "identity" }] : []
    },
    async retrieveAuthIdentity() { return { app_metadata: { user_id: "staff" } } },
    async authenticate(_provider, { body }) {
      return body.password === password ? { success: true, authIdentity: { id: "identity" } } : { success: false }
    },
    async updateProvider(_provider, data) { writes.push(data); return { success: true } },
  }
  const scope = { resolve: key => ({
    [Modules.AUTH]: auth,
    [Modules.LOCKING]: { execute: async (_key, fn) => fn() },
    admission: { listStaffMembers: async () => role ? [{ role }] : [] },
  })[key] }
  return { scope, writes, auth }
}

test("checks the current password and the new password before changing it", async () => {
  const { scope, writes } = fixture()
  const body = { current_password: password, password: "x".repeat(128), confirmation: "x".repeat(128) }
  const call = (data) => changePassword({ scope, auth_context: context, body: data })
  await assert.rejects(call({ ...body, current_password: "wrong" }), { type: "invalid_data" })
  await assert.rejects(call({ ...body, confirmation: "not the same" }), { type: "invalid_data" })
  assert.deepEqual(writes, [])
  await call(body)
  assert.deepEqual(writes, [{ entity_id: "staff@example.test", password: body.password }])
})

test("only a manager may use staff email recovery", async () => {
  for (const role of ["manager", "administrator", null]) {
    const { scope } = fixture(role)
    assert.equal(await resetRecipient(scope, "user", "staff@example.test"), role === "manager" ? "staff" : null)
    assert.equal(await resetRecipient(scope, "user", "unknown@example.test"), null)
  }
})

test("a password generation change rejects old authenticated contexts", async () => {
  const { scope, auth } = fixture()
  await checkPasswordSession(scope, context)
  auth.retrieveAuthIdentity = async () => ({ app_metadata: { pride_password_generation: "2" } })
  await assert.rejects(checkPasswordSession(scope, context), { type: "unauthorized" })
  await checkPasswordSession(scope, { ...context, app_metadata: { pride_password_generation: "2" } })
  await checkPasswordSession(scope, undefined)
})

test("a reset requires matching passwords within the same limits", () => {
  for (const count of [11, 129]) assert.throws(() => resetPasswordBody({ password: "x".repeat(count) }))
  for (const count of [12, 128]) assert.equal(resetPasswordBody({ password: "x".repeat(count) }).password.length, count)
})

const { ContainerRegistrationKeys, generateJwtToken } = require("@medusajs/framework/utils")
const { passwordMailConfig, passwordMailAudience } = require("../src/lib/password-mail.ts")
const { requireFreshAuth, requireFreshPassword, validatePasswordUpdate, guardPasswordRefresh } = require("../src/lib/password-auth.ts")
const route = require("../src/api/middlewares.ts").default
const migration = require("../src/modules/admission/migrations/Migration20261209180000.ts").Migration20261209180000
const { POST: change } = require("../src/api/admin/portal/password/change/route.ts")
const { POST: request } = require("../src/api/portal/password/request/route.ts")
const { default: subscriber } = require("../src/subscribers/password-reset.ts")
const secret = "unit-test-password-jwt-only"
function requestContext(role) {
  const { scope, auth, writes } = fixture(role)
  const resolve = scope.resolve
  scope.resolve = key => key === ContainerRegistrationKeys.CONFIG_MODULE ? { projectConfig: { http: { jwtSecret: secret } } } : resolve(key)
  const req = { scope, auth_context: context, headers: {}, body: { password } }
  return { req, auth, writes }
}

test("portal and Medusa session guards compare the signed generation", async () => {
  const { req, auth } = requestContext()
  let calls = 0
  const next = () => { calls++ }
  await requireFreshPassword(req, {}, next)
  req.headers.authorization = `Bearer ${generateJwtToken(context, { secret, expiresIn: "5m" })}`
  await requireFreshAuth(req, {}, next)
  auth.retrieveAuthIdentity = async () => ({ app_metadata: { pride_password_generation: "new" } })
  await assert.rejects(requireFreshAuth(req, {}, next), { type: "unauthorized" })
  req.session = { auth_context: context }
  await assert.rejects(requireFreshAuth(req, {}, next), { type: "unauthorized" })
  await assert.rejects(requireFreshPassword(req, {}, next), { type: "unauthorized" })
  assert.equal(calls, 2)
  await assert.rejects(guardPasswordRefresh(req, {}, next), { type: "unauthorized" })
})

test("an email reset token cannot change an account promoted to administrator", async () => {
  const { req } = requestContext("administrator")
  const reset = { entity_id: "staff@example.test", purpose: "reset", actor_type: "user" }
  req.headers.authorization = `Bearer ${generateJwtToken(reset, { secret, expiresIn: "5m", jwtOptions: { audience: passwordMailAudience } })}`
  await assert.rejects(validatePasswordUpdate(req, {}, assert.fail), { type: "forbidden" })
  let accepted = false
  req.headers.authorization = `Bearer ${generateJwtToken(reset, { secret, expiresIn: "5m" })}`
  await validatePasswordUpdate(req, {}, () => { accepted = true })
  assert.equal(accepted, true)
})

test("account routes support password changes and return an identical acceptance without mail", async () => {
  const { req } = requestContext()
  const status = []
  const res = { sendStatus: code => status.push(code) }
  req.body = { current_password: password, password, confirmation: password }
  await change(req, res)
  req.body = { actor: "user", email: "staff@example.test" }
  await request(req, res)
  await subscriber({ event: { data: req.body }, container: req.scope })
  assert.deepEqual(status, [204, 202])
  const passwordGate = route.routes.find(item => item.matcher === "/admin/*").middlewares[0]
  req.originalUrl = "/admin/portal/password/change"
  req.method = "POST"
  await passwordGate(req, res, () => status.push("allowed"))
  assert.equal(status.at(-1), "allowed")
  const blocked = route.routes.find(item => item.matcher === "/auth/*/*/reset-password").middlewares[0]
  assert.throws(blocked, { type: "forbidden" })
})

test("SMTP requires TLS and credentials outside the local test inbox", () => {
  assert.equal(passwordMailConfig({}), null)
  assert.throws(() => passwordMailConfig({ SMTP_HOST: "smtp.test", PASSWORD_RESET_ORIGIN: "http://example.test" }))
  const config = passwordMailConfig({ SMTP_HOST: "smtp.test", PASSWORD_RESET_ORIGIN: "https://example.test", SMTP_USER: "test@example.test", SMTP_PASSWORD: "unit-only" })
  assert.equal(config.transport.port, 587)
  const dev = passwordMailConfig({ SMTP_HOST: "127.0.0.1", SMTP_PORT: "1025", PASSWORD_RESET_ORIGIN: "http://127.0.0.1:3000" })
  assert.equal(dev.transport.port, 1025)
  assert.equal(dev.transport.ignoreTLS, undefined)
  assert.equal(dev.transport.auth, undefined)
})

test("migration tracks the native password write rather than only the Pride route", async () => {
  const sql = []
  const addSql = statement => sql.push(statement)
  await migration.prototype.up.call({ addSql })
  await migration.prototype.down.call({ addSql })
  assert.ok(sql.some(statement => /after update of provider_metadata on provider_identity/.test(statement)))
  assert.ok(sql.some(statement => /delete from auth_password_reset_token where/.test(statement)))
  assert.ok(sql.some(statement => /drop trigger portal_password_changed/.test(statement)))
})

test("refresh cannot attach a generation from a concurrent password change", async () => {
  const { req } = requestContext()
  const tokenFor = app_metadata => generateJwtToken({ ...context, app_metadata }, { secret, expiresIn: "5m" })
  req.headers.authorization = `Bearer ${tokenFor({})}`
  let status = 200
  const res = { json: body => body, status: code => { status = code } }
  await guardPasswordRefresh(req, res, () => {})
  const response = { token: tokenFor({}) }
  assert.equal(res.json(response), response)
  res.json({ token: tokenFor({ pride_password_generation: "new" }) })
  assert.equal(status, 401)
})
