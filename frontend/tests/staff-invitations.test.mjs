import assert from "node:assert/strict"
import { afterEach, mock, test } from "bun:test"
import { Window } from "happy-dom"
import { act, createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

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
mock.module("next/link", () => ({
  default: ({ prefetch: _prefetch, ...props }) => createElement("a", props),
}))
mock.module("next/navigation", () => ({
  useRouter: () => ({ refresh }),
  redirect: path => { throw new Error(`redirect ${path}`) },
  notFound: () => { throw new Error("not found") },
}))

const { GrantForm } = await import("../src/app/staff/team/grant-form")
const { grantManager } = await import("../src/app/staff/team/actions")
const { default: ActivateManager } = await import("../src/app/staff/activate/page")
const { activateManager, previewManagerInvitation } = await import("../src/app/staff/activate/actions")
const { default: Team } = await import("../src/app/staff/team/page")
const { staffEmails } = await import("../src/lib/staff")
const { CompanyControls } = await import("../src/app/staff/[id]/controls")
const { default: CompanyPage } = await import("../src/app/staff/[id]/page")
const { default: StaffOrder } = await import("../src/app/staff/orders/[id]/page")
const { updateOrder } = await import("../src/app/staff/orders/actions")
const { ChatThread } = await import("../src/app/chat/thread")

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

const company = {
  id: "pco_company", status: "approved", company_name: "Test company",
  email: "buyer@example.test", callback_moscow_from: "2026-12-10T09:00:00",
  callback_moscow_until: "2026-12-10T10:00:00",
}

test("company forms work without a manager assignment and only enable controls after mounting", async () => {
  const markup = renderToStaticMarkup(createElement(CompanyControls, { company, members: [] }))
  assert.match(markup, /<button[^>]*type="submit"[^>]*disabled[^>]*>Выдать приглашение/)
  assert.doesNotMatch(markup, /manager_id/)

  const buyer = { id: "pcm_buyer", status: "active", email: "other@example.test" }
  const content = () => createElement(CompanyControls, { company, members: [buyer] })
  await renderInDom(content, "https://portal.example.test/staff/pco_company", async (window, document) => {
    const formFor = operation => [...document.forms].find(form => form.elements.operation.value === operation)
    assert.equal(formFor("decision"), undefined)
    const inviteForm = formFor("invite")
    const invite = inviteForm.querySelector("button[type=submit]")
    assert.ok(invite && !invite.disabled)
    const disable = formFor("disable-member").querySelector("button[type=submit]")
    assert.ok(disable && !disable.disabled)

    api.mockRejectedValueOnce(new PortalError(409))
    await act(async () => inviteForm.requestSubmit(invite))
    const replacement = [...document.forms].find(form => form.elements.replace?.value === "true")
    assert.ok(replacement)
    const replaceButton = replacement.querySelector("button[type=submit]")
    assert.ok(replaceButton && !replaceButton.disabled)
    api.mockResolvedValueOnce({ email: company.email, token, expires_at: "2026-12-10T12:00:00Z" })
    await act(async () => replacement.requestSubmit(replaceButton))
    assert.deepEqual(api.mock.lastCall[1].body, { email: company.email, replace: true })

    const copy = document.querySelector("button[type=button]")
    const write = mock().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: write } })
    await act(async () => copy.click())
    assert.match(write.mock.lastCall[0], new RegExp(`/activate#${token}`))
  })
})

test("company and order pages show the current manager's controls and recorded author", async () => {
  const order = {
    id: "por_order", status: "submitted", company_id: company.id, proposal: null,
    created_at: "2026-12-10T09:00:00Z", effective_items: [], effective_total_kopecks: 15000000, items: [],
  }
  const message = { id: "history", text: "Запись в истории", author_email: email, created_at: order.created_at }
  const params = id => ({ params: Promise.resolve({ id }) })
  const context = (role, currentCompany) => {
    api.mockImplementation(async url => {
      if (url === "/admin/portal/me") return { role }
      if (url.startsWith("/admin/portal/staff?")) throw new PortalError(403)
      if (url.endsWith("/members")) return { members: [] }
      if (url.endsWith("/messages")) return { messages: [message] }
      if (url.endsWith(order.id)) return { order }
      if (url.endsWith(company.id)) return { company: currentCompany }
      throw new Error(`Unexpected portal request ${url}`)
    })
  }
  context("manager", company)
  const companyMarkup = renderToStaticMarkup(await CompanyPage(params(company.id)))
  assert.match(companyMarkup, /Выдать приглашение/)
  assert.doesNotMatch(companyMarkup, /manager_id/)
  const manager = renderToStaticMarkup(await StaffOrder(params(order.id)))
  assert.match(manager, /Подтвердить заявку/)
  assert.match(manager, /manager@example\.test/)

  for (const [role, currentCompany] of [
    ["administrator", company], ["manager", { ...company, status: "rejected" }],
  ]) {
    context(role, currentCompany)
    const readOnly = renderToStaticMarkup(await StaffOrder(params(order.id)))
    assert.doesNotMatch(readOnly, /Подтвердить заявку/)
  }
  api.mockRejectedValueOnce(new PortalError(403))
  assert.match((await updateOrder(order.id, {}, field({ operation: "confirm" }))).error, /менеджер портала/)
})

test("chat shows a named manager when the feed provides an author", async () => {
  api.mockResolvedValue({ messages: [
    { id: "manager", sender_type: "manager", text: "Именное сообщение", author_email: email, created_at: "2026-12-10T09:00:00Z" },
    { id: "buyer", sender_type: "customer", text: "Ответ", created_at: "2026-12-10T09:01:00Z" },
  ], has_more: false })
  const markup = renderToStaticMarkup(await ChatThread({ company: company.id, query: {} }))
  assert.match(markup, /manager@example\.test/)
  assert.match(markup, /Закупщик/)
})

const { ApplicationForm } = await import('../src/app/forms')
const { submitApplication, suggestCompanyName } = await import('../src/app/actions')
const { lookupCompany, reviewApplication } = await import('../src/app/staff/applications/actions')
const { default: ApplicationPage } = await import('../src/app/staff/applications/[id]/page')
const { ReviewForm } = await import('../src/app/staff/applications/[id]/review-form')
const { default: Staff } = await import('../src/app/staff/page')
const application = { ...company, id: 'pca_application', status: 'pending', full_name: 'Покупатель',
  phone: '+70000000000', position: 'Закупщик', company_location: 'Москва', inn: '7707083893' }
const existingCompany = { id: 'pco_company', inn: application.inn, company_name: 'Проверенная компания', company_location: 'Москва' }
const responseWith = status => new PortalError(status)

async function typeValue(window, input, value) {
  await act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value)
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}
const buttonText = (document, text) => [...document.querySelectorAll('button')].find(button => button.textContent === text)

test('application form offers the exact INN suggestion and links registered buyers to recovery', async () => {
  await renderInDom(ApplicationForm, 'https://portal.example.test/apply', async (window, document) => {
    const input = name => document.querySelector(`[name=${name}]`)
    api.mockResolvedValueOnce({ name: 'Проверенная компания' })
    await typeValue(window, input('inn'), application.inn)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)) })
    const suggestion = buttonText(document, 'Подставить: Проверенная компания')
    assert.ok(suggestion)
    await act(() => suggestion.click())
    assert.equal(input('company_name').value, 'Проверенная компания')
    for (const [name, value] of Object.entries({ full_name: application.full_name, phone: application.phone,
      email: application.email, company_location: 'Москва', position: 'Закупщик', date: '2030-01-08', from: '10:00', until: '11:00' })) {
      await typeValue(window, input(name), value)
    }
    api.mockRejectedValueOnce(responseWith(409))
    await act(async () => document.querySelector('form').requestSubmit(document.querySelector('form button:not([type=button])')))
    assert.equal(api.mock.lastCall[1].body.inn, application.inn)
    assert.match(document.body.textContent, /На этот email уже есть аккаунт/)
    assert.equal(document.querySelector('a').getAttribute('href'), '/forgot-password')
    api.mockRejectedValueOnce(responseWith(400))
    await typeValue(window, input('inn'), '7707083894')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)) })
    assert.match(document.body.textContent, /контрольные цифры ИНН/)
  })
  assert.deepEqual(await suggestCompanyName('123'), { name: null })
  assert.match((await submitApplication({}, field({}))).error, /Проверьте ИНН/)
})

test('review actions preserve the chosen company and never substitute the recipient of an application invitation', async () => {
  const id = application.id
  const action = data => reviewApplication(id, {}, field(data))
  session.mockResolvedValueOnce(undefined)
  await assert.rejects(lookupCompany(application.inn), /redirect \/staff\/login/)
  api.mockRejectedValueOnce(responseWith(400)).mockRejectedValueOnce(new Error())
  assert.match((await lookupCompany(application.inn)).error, /Проверьте ИНН/)
  assert.match((await lookupCompany(application.inn)).error, /Не удалось/)
  assert.match((await reviewApplication('invalid', {}, field({}))).error, /недоступна/)
  assert.match((await action({})).error, /Выберите действие/)
  api.mockRejectedValueOnce(responseWith(409)).mockRejectedValueOnce(new Error())
  assert.deepEqual(await action({ operation: 'invite' }), { replace: true })
  assert.match((await action({ operation: 'invite' })).error, /Не удалось выдать/)
  const invitation = { token, email: application.email, expires_at: '2030-01-08T10:00:00Z' }
  api.mockResolvedValueOnce(invitation)
  assert.deepEqual(await action({ operation: 'invite', email: 'other@example.test', replace: 'true' }), { invitation })
  assert.deepEqual(api.mock.lastCall[1].body, { replace: true })
  const approve = { operation: 'approved', inn: application.inn, checked_details: 'on', checked_company: 'on', company_id: existingCompany.id }
  api.mockRejectedValueOnce(responseWith(409)).mockRejectedValueOnce(responseWith(400)).mockResolvedValueOnce({})
  assert.match((await action(approve)).error, /Повторите поиск/)
  assert.deepEqual(api.mock.lastCall[1].body.company, { mode: 'existing', id: existingCompany.id })
  assert.match((await action({ ...approve, company_id: undefined, operation: 'rejected' })).error, /Не удалось принять/)
  await assert.rejects(action({ ...approve, company_id: existingCompany.id }), /redirect \/staff\/applications/)
})

test('review form requires a selection and two confirmations, which reset when the INN changes', async () => {
  await renderInDom(() => createElement(ReviewForm, { application }), 'https://portal.example.test/staff/applications/pca_application', async (window, document) => {
    const click = async name => {
      await act(() => buttonText(document, name).click())
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    }
    const accept = () => buttonText(document, 'Принять заявку')
    const check = input => act(() => input.click())
    assert.equal(accept().disabled, true)
    api.mockResolvedValueOnce({ company: existingCompany })
    await click('Найти компанию по ИНН')
    assert.match(document.body.textContent, /Проверенная компания/)
    const [company, details, representative] = document.querySelectorAll('input[type=checkbox]')
    await check(company)
    await check(details)
    assert.equal(accept().disabled, true)
    await check(representative)
    assert.equal(accept().disabled, false)
    await typeValue(window, document.querySelector('[name=inn]'), '500100732259')
    assert.equal(accept().disabled, true)
    assert.equal(document.querySelector('[name=company_id]'), null)
    api.mockResolvedValueOnce({ company: null })
    await click('Найти компанию по ИНН')
    await check(document.querySelector('input[type=checkbox]'))
    assert.ok(document.querySelector('[name=company_name]'))
    await typeValue(window, document.querySelector('[name=company_name]'), 'Новый кабинет')
    await typeValue(window, document.querySelector('[name=new_location]'), 'Казань')
    await check(document.querySelector('[name=checked_details]'))
    await check(document.querySelector('[name=checked_company]'))
    api.mockRejectedValueOnce(responseWith(409))
    await act(async () => document.querySelector('form').requestSubmit(accept()))
    assert.deepEqual(api.mock.lastCall[1].body.company, { mode: 'new', name: 'Новый кабинет', location: 'Казань' })
    assert.match(document.body.textContent, /Повторите поиск/)
  })
})

test('staff pages link to the original application and keep the invitation in its own approved state', async () => {
  api.mockResolvedValueOnce({ applications: [application], count: 1 }).mockRejectedValueOnce(responseWith(403))
  let html = renderToStaticMarkup(await Staff({ searchParams: Promise.resolve({}) }))
  assert.match(html, /\/staff\/applications\/pca_application/)
  api.mockResolvedValueOnce({ companies: [existingCompany], count: 1 }).mockRejectedValueOnce(responseWith(403))
  html = renderToStaticMarkup(await Staff({ searchParams: Promise.resolve({ view: 'companies' }) }))
  assert.match(html, /\/staff\/pco_company/)
  const params = Promise.resolve({ id: application.id })
  const approved = { ...application, status: 'approved', reviewed: application }
  api.mockResolvedValueOnce({ application: approved, company: existingCompany })
  html = renderToStaticMarkup(await ApplicationPage({ params }))
  assert.match(html, /Исходная анкета/)
  assert.match(html, /Проверенные данные/)
  assert.match(html, /Приглашение по заявке/)
  api.mockRejectedValueOnce(responseWith(404))
  await assert.rejects(ApplicationPage({ params }), /not found/)
  await renderInDom(() => createElement(ReviewForm, { application: approved, companyName: existingCompany.company_name }),
    'https://portal.example.test/staff/applications/pca_application', async (window, document) => {
      const invite = () => act(async () => document.querySelector('form').requestSubmit(document.querySelector('form button:not([type=button])')))
      api.mockRejectedValueOnce(responseWith(409))
      await invite()
      assert.ok(buttonText(document, 'Подтвердить перевыпуск приглашения'))
      api.mockResolvedValueOnce({ token, email: application.email, expires_at: '2030-01-08T10:00:00Z' })
      await invite()
      assert.equal(document.querySelector('a').getAttribute('href'), `/activate#${token}`)
      const write = mock().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error())
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } })
      const copy = () => act(async () => buttonText(document, 'Скопировать приглашение').click())
      await copy()
      assert.match(write.mock.lastCall[0], new RegExp(`/activate#${token}`))
      assert.match(document.body.textContent, /Приглашение скопировано/)
      await copy()
      assert.match(document.body.textContent, /Скопируйте адрес ссылки/)
    })
})

test('chat actions forward copy recipients and current session without creating a second message', async () => {
  const { sendMessage, recordRead, repeatCopy } = await import('../src/app/chat/actions')
  const data = field({ text: 'Hello', request_id: 'request', copy_to: 'member' })
  api.mockResolvedValue({})
  assert.deepEqual(await sendMessage('pco_a', undefined, data), {sent:true})
  assert.deepEqual(api.mock.lastCall[1].body.copy_to, ['member'])
  assert.ok(await repeatCopy('pco_a', 'pcm_a', data))
  assert.equal(api.mock.lastCall[0], '/admin/portal/companies/pco_a/chat/copies')
  assert.deepEqual(api.mock.lastCall[1].body, {id:'pcm_a', recipients:['member'], request_id:'request'})
  await recordRead(undefined, ['pcm_a'])
  assert.equal(api.mock.lastCall[0], '/portal/chat/read')
  api.mockRejectedValueOnce(new Error('offline'))
  assert.equal(await repeatCopy('pco_a', 'pcm_a', data), false)
  const { default: OrderPage } = await import('../src/app/orders/[id]/page')
  api.mockResolvedValueOnce({order:{id:'por_a',created_at:'2026-01-01'}}).mockResolvedValueOnce({messages:[]})
  const order = await OrderPage({params: Promise.resolve({id:'por_a'})})
  assert.match(renderToStaticMarkup(order.props.children[0]), /chat\?order_id=por_a/)
})

test('chat refreshes once per revision, resumes visible reading and stops after unmount', async () => {
  const { LiveChat } = await import('../src/app/chat/live')
  const { Receipts } = await import('../src/app/chat/receipts')
  let socket, observe
  const original = { WebSocket: globalThis.WebSocket, IntersectionObserver: globalThis.IntersectionObserver }
  globalThis.WebSocket = class {
    constructor(url) { this.url = url; socket = this }
    close() { this.closed = true }
  }
  globalThis.IntersectionObserver = class {
    constructor(callback) { observe = callback }
    observe() {}
    disconnect() {}
  }
  try {
    const component = () => createElement('div', {'data-unread':'pcm_a'}, createElement(LiveChat, {company:'pco_a'}), createElement(Receipts,{revision:'pcm_a'}))
    api.mockResolvedValue({})
    await renderInDom(component, 'https://portal.example.test/chat', async (window, document) => {
      assert.equal(socket.url.protocol, 'wss:')
      assert.equal(socket.url.searchParams.get('company'), 'pco_a')
      const message = {data: JSON.stringify({unread:2})}
      await act(() => { socket.onmessage(message); socket.onmessage(message) })
      assert.equal(refresh.mock.calls.length, 1)
      await act(async () => observe([{target:document.querySelector('[data-unread]'),isIntersecting:true,intersectionRatio:1}]))
      assert.deepEqual(api.mock.lastCall[1].body, {ids:['pcm_a']})
      socket.onclose({code:1011})
      document.dispatchEvent(new window.Event('visibilitychange'))
      socket.onclose({code:1008})
      assert.equal(refresh.mock.calls.length, 3)
    })
    assert.ok(socket.closed)
  } finally { Object.assign(globalThis, original) }
})

test("buyer chat groups Moscow days and preserves file and order links", async () => {
  const file = { filename: "счёт.pdf", size: 2048, content_type: "application/pdf" }
  api.mockResolvedValue({ messages: [
    { id: "last", sender_type: "customer", text: "Ответ", created_at: "2026-12-10T21:03:00Z", attachments: [file, file] },
    { id: "event", sender_type: "system", text: "Создан заказ", order_id: "por_abc", created_at: "2026-12-10T21:01:00Z" },
    { id: "first", sender_type: "manager", text: "Ваш счёт", created_at: "2026-12-10T20:59:00Z", attachment: file, unread: true },
  ], has_more: true })
  const { default: ChatPage } = await import("../src/app/chat/page")
  const page = await ChatPage({ searchParams: Promise.resolve({}) })
  assert.equal(page.props.className, "buyer-messages")
  const thread = page.props.children
  const markup = renderToStaticMarkup(await thread.type(thread.props))
  assert.equal(markup.match(/class="message-day"/g)?.length, 2)
  assert.match(markup, /11 декабря 2026/)
  assert.match(markup, /23:59/)
  assert.match(markup, /data-unread="first"/)
  assert.match(markup, /data-sender="system"/)
  assert.match(markup, /PDF · 2 КиБ/)
  assert.match(markup, /message_id=last&amp;index=1/)
  assert.match(markup, /\/chat\?order_id=por_abc/)
  const filtered = renderToStaticMarkup(await ChatThread({ query: { order_id: "por_abc", page: "2" } }))
  assert.match(filtered, /Вся переписка компании/)
  assert.match(filtered, /\/chat\?order_id=por_abc&amp;page=3/)
})
