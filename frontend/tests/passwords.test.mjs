import assert from "node:assert/strict"
import { mock, test } from "bun:test"

const api = mock(async () => {})
const clearSession = mock(async () => {})
const session = mock(async () => "current-token")
class PortalError extends Error { constructor(status) { super(); this.status = status } }
mock.module("../src/lib/portal", () => ({ portalResponse: api, session, clearSession, PortalError, portal: async () => ({ companies: [], count: 0 }) }))
mock.module("next/navigation", () => ({ redirect(path) { throw new Error(`redirect ${path}`) } }))
const { changeAccountPassword, requestAccountPassword, resetAccountPassword } = await import("../src/app/password-actions")
const form = data => { const result = new FormData(); for (const [k,v] of Object.entries(data)) result.set(k,v); return result }
const password = "a-new-password-for-test"
const data = { current_password: "old-password", password, confirmation: password }

test("change keeps the role-specific route and sends the user back to log in", async () => {
  assert.ok((await changeAccountPassword("user", {}, form({ ...data, confirmation: "mismatch" }))).error)
  await assert.rejects(() => changeAccountPassword("user", {}, form(data)), /redirect \/staff\/login/)
  assert.deepEqual(api.mock.lastCall, ["/admin/portal/password/change", { token: "current-token", body: data }])
  assert.deepEqual(clearSession.mock.lastCall, ["user"])
  await assert.rejects(() => changeAccountPassword("customer", {}, form(data)), /redirect \/login/)
  session.mockResolvedValueOnce(undefined)
  await assert.rejects(() => changeAccountPassword("customer", {}, form(data)), /redirect \/login/)
  api.mockRejectedValueOnce(new PortalError(400))
  assert.match((await changeAccountPassword("customer", {}, form(data))).error, /Текущий пароль/)
})

test("request and reset send only the necessary fields and reject invalid links", async () => {
  assert.ok((await requestAccountPassword("user", {}, form({}))).error)
  assert.ok((await requestAccountPassword("user", {}, form({ email: "staff@example.test" }))).success)
  assert.deepEqual(api.mock.lastCall, ["/portal/password/request", { body: { actor: "user", email: "staff@example.test" } }])
  const token = "header.payload.signature"
  assert.ok((await resetAccountPassword({}, form({ ...data, actor: "none", token }))).error)
  api.mockRejectedValueOnce(new PortalError(401))
  assert.ok((await resetAccountPassword({}, form({ ...data, actor: "customer", token }))).error)
  await assert.rejects(() => resetAccountPassword({}, form({ ...data, actor: "customer", token })), /redirect \/login/)
  assert.deepEqual(api.mock.lastCall, ["/auth/customer/emailpass/update", { token, body: { password } }])
  api.mockRejectedValueOnce(new Error("unavailable"))
  assert.ok((await requestAccountPassword("user", {}, form({ email: "staff@example.test" }))).error)
})

const { createElement, act } = await import("react")
const { renderToStaticMarkup } = await import("react-dom/server")
const { createRoot } = await import("react-dom/client")
const { Window } = await import("happy-dom")
mock.module("../src/app/actions", () => ({ activate: mock(), login: mock(), submitApplication: mock(), suggestCompanyName: mock(), logout: mock() }))
mock.module("../src/lib/staff", () => ({ staffDirectory: async () => null }))
const { default: Staff } = await import("../src/app/staff/page")
const { default: Login } = await import("../src/app/login/page")
const { default: StaffLogin } = await import("../src/app/staff/login/page")
const { default: ClientPassword } = await import("../src/app/account/password/page")
const { default: StaffPassword } = await import("../src/app/staff/password/page")
const { default: ForgotPassword } = await import("../src/app/forgot-password/page")
const { default: ResetPassword } = await import("../src/app/reset-password/page")

test("account and login pages expose the correct password flows", async () => {
  const html = async (component, props) => renderToStaticMarkup(await component(props))
  assert.match(await html(Staff, { searchParams: Promise.resolve({}) }), /href="\/staff\/password"/)
  assert.match(await html(Login, {}), /href="\/forgot-password"/)
  assert.match(await html(StaffLogin, { searchParams: Promise.resolve({ password: "changed" }) }), /Пароль обновлён/)
  assert.match(await html(StaffLogin, {}), /href="\/forgot-password\?role=staff"/)
  assert.match(await html(ClientPassword), /name="current_password"/)
  assert.match(await html(ClientPassword), /<button type="submit"/)
  assert.match(await html(ForgotPassword, { searchParams: Promise.resolve({}) }), /<button type="submit"/)
  assert.match(await html(StaffPassword), /name="confirmation"/)
  session.mockResolvedValueOnce(undefined)
  await assert.rejects(() => ClientPassword(), /redirect \/login/)
  session.mockResolvedValueOnce(undefined)
  await assert.rejects(() => StaffPassword(), /redirect \/staff\/login/)
  assert.match(await html(ForgotPassword, { searchParams: Promise.resolve({ role: "staff" }) }), /админку Medusa/)
  assert.match(await html(ForgotPassword, { searchParams: Promise.resolve({}) }), /Email для входа/)
  assert.match(await html(ResetPassword), /Проверяем ссылку/)
})

test("reset form reads the fragment without posting it in the URL", async () => {
  const window = new Window({ url: "https://example.test/reset-password#token=header.payload.signature&actor=customer" })
  globalThis.window = window
  globalThis.document = window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  try {
    const root = createRoot(window.document.body)
    await act(async () => root.render(createElement(ResetPassword)))
    assert.equal(window.document.querySelector('[name="token"]').value, "header.payload.signature")
    assert.equal(window.document.querySelector('[name="actor"]').value, "customer")
    assert.equal(window.document.querySelector("form button").getAttribute("type"), "submit")
    await act(async () => root.unmount())
    window.location.hash = ""
    const invalid = createRoot(window.document.body)
    await act(async () => invalid.render(createElement(ResetPassword)))
    assert.match(window.document.body.textContent, /Откройте полную ссылку/)
    await act(async () => invalid.unmount())
  } finally {
    delete globalThis.window
    delete globalThis.document
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
    await window.happyDOM.close()
  }
})
