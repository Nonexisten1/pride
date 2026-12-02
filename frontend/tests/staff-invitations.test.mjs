import assert from "node:assert/strict"
import { afterEach, mock, test } from "bun:test"
import { Window } from "happy-dom"
import { act, createElement } from "react"

const api = mock()
const session = mock(async () => "staff-session")
const refresh = mock()
class PortalError extends Error {
  constructor(status) {
    super(`Portal returned ${status}`)
    this.status = status
  }
}

mock.module("../src/lib/portal", () => ({ portal: api, session, PortalError, clearSession: mock(), signIn: mock() }))
mock.module("server-only", () => ({}))
mock.module("next/cache", () => ({ revalidatePath: refresh }))
mock.module("next/navigation", () => ({
  redirect: path => { throw new Error(`redirect ${path}`) },
  notFound: () => { throw new Error("not found") },
}))

const { GrantForm } = await import("../src/app/staff/team/grant-form")
const { grantManager } = await import("../src/app/staff/team/actions")
const { default: ActivateManager } = await import("../src/app/staff/activate/page")
const { activateManager, previewManagerInvitation } = await import("../src/app/staff/activate/actions")
const { default: Team } = await import("../src/app/staff/team/page")
const { staffEmails } = await import("../src/lib/staff")

const email = "manager@example.test"
const token = "a".repeat(64)
const field = data => {
  const form = new FormData()
  for (const [name, value] of Object.entries(data)) form.set(name, value)
  return form
}

afterEach(() => {
  api.mockReset()
  refresh.mockClear()
  session.mockClear()
})

test("team actions forward confirmations and handle authentication and failed requests", async () => {
  api.mockResolvedValue({ email, status: "new" })
  assert.equal((await grantManager({}, field({ email }))).status, "new")
  assert.equal(refresh.mock.calls.length, 0)
  assert.deepEqual(api.mock.lastCall, ["/admin/portal/staff/invitations", {
    token: "staff-session",
    body: { email, operation: "lookup", invitation_id: undefined, expires_at: undefined, user_id: undefined },
  }])

  const changes = { email, operation: "replace", invitation_id: "psi_one", expires_at: "2026-12-10T12:00:00Z", user_id: "usr_one" }
  await grantManager({}, field(changes))
  assert.deepEqual(api.mock.lastCall[1].body, changes)
  assert.deepEqual(refresh.mock.calls, [["/staff/team"]])

  session.mockResolvedValueOnce(undefined)
  await assert.rejects(() => grantManager({}, field({ email })), /redirect \/staff\/login/)
  api.mockRejectedValueOnce(new PortalError(401)).mockRejectedValueOnce(new PortalError(403)).mockRejectedValueOnce(new Error())
  await assert.rejects(() => grantManager({}, field({ email })), /redirect \/staff\/login/)
  await assert.rejects(() => grantManager({}, field({ email })), /not found/)
  assert.match((await grantManager({}, field({ email }))).error, /Не удалось/)
})

test("activation actions check confirmation and map preview and acceptance errors", async () => {
  assert.match((await activateManager({}, field({ password: "first", confirmation: "other" }))).error, /совпадать/)
  assert.equal(api.mock.calls.length, 0)
  const data = { token, first_name: "Тест", last_name: "Менеджер", password: "test-password", confirmation: "test-password" }
  api.mockResolvedValue({ email })
  assert.deepEqual(await activateManager({}, field(data)), { email })
  assert.deepEqual(api.mock.lastCall, ["/portal/staff-invitations/accept", { body: data }])
  assert.deepEqual(await previewManagerInvitation(token), { email })
  assert.deepEqual(api.mock.lastCall, ["/portal/staff-invitations", { body: { token } }])

  api.mockRejectedValueOnce(new PortalError(400)).mockRejectedValueOnce(new Error())
  assert.match((await activateManager({}, field(data))).error, /Проверьте/)
  assert.match((await activateManager({}, field(data))).error, /Попробуйте/)
  api.mockRejectedValueOnce(new PortalError(400)).mockRejectedValueOnce(new Error())
  assert.match((await previewManagerInvitation(token)).error, /Запросите/)
  assert.match((await previewManagerInvitation(token)).error, /Обновите/)
})

test("team directory includes staff names when requested and falls back to email", async () => {
  const staff = [{ user_id: "one", role: "manager" }, { user_id: "two", role: "administrator" }]
  const users = [{ id: "one", email, first_name: "Тест", last_name: "Менеджер" }, { id: "two", email: "admin@example.test" }]
  api.mockResolvedValueOnce({ staff, count: staff.length }).mockResolvedValue({ users })
  const team = await Team()
  assert.equal(team.type, Symbol.for("react.fragment"))
  assert.match(api.mock.lastCall[0], /fields=id%2Cemail%2Cfirst_name%2Clast_name/)
  assert.deepEqual([...await staffEmails("staff-session", staff, true)], [
    ["one", `Тест Менеджер (${email})`], ["two", "admin@example.test"],
  ])
  assert.deepEqual([...await staffEmails("staff-session", staff)], [["one", email], ["two", "admin@example.test"]])
})

async function renderInDom(component, url, exercise) {
  const window = new Window({ url })
  const globals = { window, document: window.document, navigator: window.navigator, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true }
  const descriptors = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
  const { createRoot } = await import("react-dom/client")
  const root = createRoot(document.body)
  try {
    await act(() => root.render(createElement(component)))
    await exercise(window, document)
  } finally {
    await act(() => root.unmount())
    await window.happyDOM.close()
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  }
}

test("team invitation form offers operations for the current email and supports clipboard fallback", async () => {
  await renderInDom(GrantForm, "https://portal.example.test/staff/team", async (window, document) => {
    const input = document.querySelector("input[name=email]")
    const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set
    await act(() => {
      setValue.call(input, email)
      input.dispatchEvent(new window.Event("input", { bubbles: true }))
    })
    const button = name => document.querySelector(`button[value=${name}]`)
    const submit = name => act(async () => {
      document.querySelector("form").requestSubmit(button(name))
      await window.happyDOM.whenAsyncComplete()
    })
    const expiry = "2026-12-10T12:00:00Z"
    for (const [state, expected] of [
      [{ status: "unassigned", user_id: "usr_one" }, "Назначить менеджером"],
      [{ status: "manager" }, "У сотрудника есть роль менеджера"],
      [{ status: "administrator" }, "У сотрудника есть роль администратора"],
      [{ status: "email_in_use" }, "Укажите другой рабочий email"],
      [{ status: "expired", expires_at: expiry }, "Срок приглашения истёк"],
      [{ status: "revoked" }, "Приглашение отозвано"],
      [{ status: "new" }, "Создать приглашение"],
    ]) {
      api.mockResolvedValueOnce({ email, ...state })
      await submit("lookup")
      assert.ok(document.body.textContent.includes(expected), expected)
    }
    api.mockResolvedValueOnce({ email, status: "pending", token, expires_at: expiry, invitation_id: "psi_one" })
    await submit("issue")
    assert.ok(document.body.textContent.includes("Ожидает активации до"))
    assert.ok(button("replace") && button("revoke"))
    window.confirm = () => false
    const calls = api.mock.calls.length
    await act(async () => { button("replace").click() })
    await act(async () => { button("revoke").click() })
    assert.equal(api.mock.calls.length, calls)
    const letter = document.querySelector("textarea").value
    assert.ok(letter.includes(`https://portal.example.test/staff/activate#${token}`))
    const copy = document.querySelector('button[type="button"]')
    const write = mock().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(undefined)
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: write } })
    await act(async () => { copy.click() })
    assert.ok(document.body.textContent.includes("Скопируйте текст из поля письма вручную."))
    await act(async () => { copy.click() })
    assert.ok(document.body.textContent.includes("Текст скопирован."))
    assert.deepEqual(write.mock.lastCall, [letter])
  })
})

test("activation form handles an incomplete or rejected link and requires matching passwords", async () => {
  await renderInDom(ActivateManager, "https://portal.example.test/staff/activate", async (_window, document) => {
    assert.ok(document.body.textContent.includes("Откройте полную ссылку"))
  })
  api.mockRejectedValueOnce(new PortalError(400))
  const link = `https://portal.example.test/staff/activate#${token}`
  await renderInDom(ActivateManager, link, async (_window, document) => {
    assert.ok(document.body.textContent.includes("Запросите новое приглашение"))
  })
  api.mockResolvedValue({ email })
  await renderInDom(ActivateManager, link, async (_window, document) => {
    assert.equal(document.querySelector("strong").textContent, email)
    const form = document.querySelector("form")
    const fill = (name, value) => { form.querySelector(`[name=${name}]`).value = value }
    fill("first_name", "Тест")
    fill("last_name", "Менеджер")
    fill("password", "test-password")
    fill("confirmation", "different-password")
    const calls = api.mock.calls.length
    await act(() => form.requestSubmit(form.querySelector("button")))
    assert.equal(api.mock.calls.length, calls)
    assert.ok(document.body.textContent.includes("Пароли должны совпадать"))
    fill("confirmation", "test-password")
    await act(() => form.requestSubmit(form.querySelector("button")))
    assert.ok(document.body.textContent.includes("Доступ активирован"))
    assert.equal(document.querySelector("a").getAttribute("href"), "/staff/login")
  })
})
