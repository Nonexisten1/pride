const { test } = require("node:test")
const assert = require("node:assert/strict")
const { readFileSync } = require("node:fs")
const { resolve } = require("node:path")
const { randomInt, randomUUID } = require("node:crypto")
const { crc32 } = require("node:zlib")
const testInn = () => {
  const prefix = String(randomInt(100000000, 1000000000))
  const weights = [2, 4, 10, 3, 5, 9, 4, 6, 8]
  return prefix + (weights.reduce((sum, weight, i) => sum + weight * Number(prefix[i]), 0) % 11 % 10)
}
const base = process.env.ADMISSION_TEST_URL ?? "http://127.0.0.1:9000"
const call = async (path, { token, body, method = "GET", key, cookie } = {}) => {
  const response = await fetch(base + path, {
    method, signal: AbortSignal.timeout(20000), redirect: "error",
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}), ...(key ? { "x-publishable-api-key": key } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const contentType = response.headers.get("content-type") ?? ""
  const data = contentType.includes("json") ? await response.json() :
    /^(application\/pdf|image\/jpeg|image\/png|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet)(?:;|$)/.test(contentType) ? Buffer.from(await response.arrayBuffer()) : {}
  return { status: response.status, data, headers: response.headers }
}
const login = async (email, password, actor = "user") => {
  const result = await call(`/auth/${actor}/emailpass`, { method: "POST", body: { email, password } })
  assert.equal(result.status, 200, "Fixture login failed")
  return result.data.token
}

async function checkEvents(email, expected) {
  if (process.env.EMAIL_DELIVERY_MODE !== "capture") return
  const api = `${process.env.MAIL_TEST_API}/api/v1`
  const found = new Map()
  for (let attempt = 0; attempt < 100; attempt++) {
    const { messages } = await (await fetch(`${api}/messages?limit=500`)).json()
    for (const item of messages) {
      if (found.has(item.ID) || !item.To.some(to => to.Address === email)) continue
      const { Text } = await (await fetch(`${api}/message/${item.ID}`)).json()
      found.set(item.ID, { subject: item.Subject, text: Text })
    }
    const counts = expected.map(([title, id = ""]) => Array.from(found.values()).filter(
      mail => mail.subject === `Pride: ${title}` && mail.text.includes(id)).length)
    if (counts.every((count, i) => count >= (expected[i][2] ?? 1))) {
      assert.deepEqual(counts, expected.map(([, , count = 1]) => count))
      return
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  assert.fail(`Missing notification: ${expected.map(([title]) => title).join(", ")}`)
}

async function checkInvitationMail(email, path, token) {
  if (process.env.EMAIL_DELIVERY_MODE !== "capture") return
  const api = `${process.env.MAIL_TEST_API}/api/v1`
  const link = `${process.env.PASSWORD_RESET_ORIGIN}${path}#${token}`
  const read = async url => (await fetch(url, { signal: AbortSignal.timeout(3000) })).json()
  for (let attempt = 0; attempt < 60; attempt++) {
    const { messages } = await read(`${api}/messages?limit=500`)
    for (const item of messages.filter(m => m.To.some(to => to.Address === email))) {
      const { Text, HTML } = await read(`${api}/message/${item.ID}`)
      if (Text.includes(link) && HTML.includes(link)) return
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  assert.fail(`Missing current invitation in Mailpit for ${path}`)
}

test("managers share admission, orders and chat while buyers are isolated by company", async () => {
  for (let attempt = 0; attempt < 40; attempt++) {
    try { if ((await call("/health")).status === 200) break } catch (error) { if (attempt === 39) throw error }
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  const hours = await call("/portal/callback-hours")
  assert.equal(hours.status, 200)
  assert.deepEqual(hours.data, { timezone: "Europe/Moscow", weekdays: [1, 2, 3, 4, 5], opens: "08:00", closes: "17:00" })
  const fixtures = JSON.parse(readFileSync(resolve(process.env.ADMISSION_FIXTURE_PATH ?? "../.tools/admission-fixtures.json"), "utf8"))
  const publicStaffSignup = await call("/auth/user/emailpass/register", { method: "POST",
    body: { email: `blocked-staff-${randomUUID()}@example.test`, password: `Test-${randomUUID()}` } })
  assert.equal(publicStaffSignup.status, 403, "Public staff registration must not reserve invited company emails")
  const admin = await login(process.env.SMOKE_ADMIN_EMAIL, process.env.SMOKE_ADMIN_PASSWORD)
  const managerA = await login(fixtures.managers[0].email, fixtures.managers[0].password)
  const managerB = await login(fixtures.managers[1].email, fixtures.managers[1].password)
  assert.equal((await call("/admin/portal/me")).status, 401)
  assert.deepEqual((await call("/admin/portal/me", { token: admin })).data, { role: "administrator" })
  assert.deepEqual((await call("/admin/portal/me", { token: managerA })).data, { role: "manager" })
  const staffPath = "/admin/portal/staff"
  const self = await call("/admin/users/me", { token: admin })
  assert.equal(self.status, 200)
  const grantManager = (user_id, token = admin) => call(staffPath, {
    method: "POST", token, body: { user_id, role: "manager", create_only: true },
  })
  assert.equal((await grantManager(self.data.user.id)).status, 409, "Granting manager access must preserve an existing administrator role")
  assert.equal((await grantManager(fixtures.managers[0].user_id, managerA)).status, 403)
  const employee = fixtures.unassignedStaff
  assert.ok(employee, "Regenerate the admission fixtures")
  const employeeToken = await login(employee.email, employee.password)
  assert.equal((await call("/admin/portal/me", { token: employeeToken })).status, 403)
  assert.equal((await call("/admin/portal/companies", { token: employeeToken })).status, 403)
  const invitationPath = staffPath + "/invitations"
  const manage = (operation, email, extra = {}, token = admin) => call(invitationPath, {
    method: "POST", token, body: { operation, email, ...extra },
  })
  const unassigned = await manage("lookup", employee.email)
  assert.equal(unassigned.data.status, "unassigned")
  assert.equal((await manage("grant", employee.email, { user_id: "different_user" })).status, 400)
  const grant = await manage("grant", employee.email, { user_id: unassigned.data.user_id })
  assert.equal(grant.status, 200)
  assert.equal(grant.data.status, "manager")
  assert.equal((await grantManager(employee.user_id)).data.staff.role, "manager")
  assert.equal((await call("/admin/portal/companies", { token: employeeToken })).status, 200)
  const firstPage = await call(staffPath + "?limit=1", { token: admin })
  const nextPage = await call(staffPath + "?limit=1&offset=1", { token: admin })
  assert.equal(firstPage.status, 200)
  assert.equal(nextPage.status, 200)
  assert.equal(firstPage.data.staff.length, 1)
  assert.equal(nextPage.data.staff.length, 1)
  assert.equal(firstPage.data.count, nextPage.data.count)
  assert.notEqual(firstPage.data.staff[0].id, nextPage.data.staff[0].id)
  assert.equal((await call("/admin/portal/manager-statistics", { token: admin })).status, 404)
  const email = `company-${randomUUID()}@example.test`
  const date = new Date(Date.now() + 86400000)
  date.setUTCHours(7, 0, 0, 0)
  while ([0, 6].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate() + 1)
  const from = date.toISOString().slice(0, 10) + "T10:00:00+03:00"
  const until = date.toISOString().slice(0, 10) + "T11:00:00+03:00"
  const application = { full_name: "Тестовый Контакт Клиента", phone: "+79990000001", company_name: "Тестовая организация",
    position: "Закупщик", company_location: "Москва", inn: testInn(), email, callback_from: from, callback_until: until, callback_timezone: "Europe/Moscow" }
  assert.equal((await call("/portal/applications", { method: "POST", body: { ...application, email: "bad" } })).status, 400)
  for (let i = 0; i < 2; i++) {
    const submitted = await call("/portal/applications", { method: "POST", body: application })
    assert.equal(submitted.status, 202)
    assert.deepEqual(submitted.data, { accepted: true })
  }
  assert.equal((await call("/admin/portal/applications")).status, 401)
  assert.equal((await call("/portal/company-suggestion", { method: "POST", body: { inn: "123" } })).status, 400)
  assert.equal((await call("/portal/applications", { method: "POST", body: { ...application, inn: "0000000000" } })).status, 400)
  if (process.env.DADATA_API_KEY === "") {
    for (const inn of [application.inn, "500100732259"]) {
      const suggestion = await call("/portal/company-suggestion", { method: "POST", body: { inn } })
      assert.equal(suggestion.status, 200)
      assert.deepEqual(suggestion.data, { name: null })
    }
  }
  const listFor = (address, token = admin) => call(`/admin/portal/applications?email=${encodeURIComponent(address)}`, { token })
  const listed = await listFor(email)
  assert.equal(listed.status, 200)
  assert.equal(listed.data.count, 1)
  const rejectedApplicationPath = `/admin/portal/applications/${listed.data.applications[0].id}`
  const applicationAction = (path, name, token, body) => call(`${path}/${name}`, { method: "POST", token, body })
  for (const token of [managerA, managerB, employeeToken]) {
    assert.equal((await listFor(email, token)).data.count, 1)
    assert.equal((await call(rejectedApplicationPath, { token })).status, 200)
  }
  assert.equal((await call("/admin/customers", { token: managerA })).status, 403)
  assert.equal((await call("/admin/products", { token: managerA })).status, 403)
  assert.equal((await call("/admin/invites", { token: managerA })).status, 403)
  assert.equal((await call("/admin/portal/staff", { token: managerA })).status, 403)
  assert.equal((await applicationAction(rejectedApplicationPath, "invite", managerA, {})).status, 400)
  assert.equal((await applicationAction(rejectedApplicationPath, "decision", managerB, { status: "rejected" })).status, 200)
  assert.equal((await call("/portal/applications", { method: "POST", body: application })).status, 202)
  const renewed = await listFor(email)
  assert.equal(renewed.data.count, 2)
  const appPath = `/admin/portal/applications/${renewed.data.applications.find(row => row.status === "pending").id}`
  const reviewedInn = testInn()
  const review = { status: "approved", inn: reviewedInn, full_name: application.full_name, phone: application.phone,
    position: application.position, company_location: "Обновлённый город из анкеты", checked_details: true, checked_company: true,
    company: { mode: "new", name: application.company_name, location: "Проверенный город" } }
  for (const field of ["checked_details", "checked_company"]) {
    assert.equal((await applicationAction(appPath, "decision", managerA, { ...review, [field]: false })).status, 400)
  }
  const decisions = await Promise.all([managerA, managerB].map(token => applicationAction(appPath, "decision", token, review)))
  assert.deepEqual(decisions.map(result => result.status).sort(), [200, 409])
  const id = decisions.find(result => result.status === 200).data.company_id
  const action = (name, token, body) => call(`/admin/portal/companies/${id}/${name}`, { method: "POST", token, body })
  const applicationDetail = await call(appPath, { token: managerA })
  assert.equal(applicationDetail.data.application.inn, application.inn)
  assert.equal(applicationDetail.data.application.reviewed.inn, reviewedInn)
  assert.equal(applicationDetail.data.company.id, id)
  const matches = `/admin/portal/applications/lookup?inn=${reviewedInn}`
  assert.equal((await call(matches)).status, 401)
  assert.equal((await call(matches, { token: managerA })).data.company.id, id)
  assert.equal((await call("/portal/applications", { method: "POST", body: { ...application, company_name: "Ignored" } })).status, 202)
  assert.equal((await listFor(email)).data.count, 2)
  assert.equal((await applicationAction(appPath, "invite", managerA, { email: "swapped@example.test" })).status, 400)
  const old = await applicationAction(appPath, "invite", managerA, {})
  assert.equal(old.status, 200)
  assert.equal(old.data.email, email)
  assert.equal((await applicationAction(appPath, "invite", managerA, {})).status, 409)
  const current = await applicationAction(appPath, "invite", managerB, { replace: true })
  assert.equal(current.status, 200)
  await checkInvitationMail(email, "/activate", current.data.token)
  const joinedEmail = `joined-${randomUUID()}@example.test`
  assert.equal((await call("/portal/applications", { method: "POST", body: { ...application, email: joinedEmail, inn: reviewedInn } })).status, 202)
  const joinedPath = `/admin/portal/applications/${(await listFor(joinedEmail)).data.applications[0].id}`
  assert.equal((await applicationAction(joinedPath, "decision", managerA, review)).status, 409)
  assert.equal((await applicationAction(joinedPath, "decision", managerA, { ...review, inn: testInn(), company: { mode: "existing", id } })).status, 409)
  assert.equal((await applicationAction(joinedPath, "decision", managerA, { ...review, company: { mode: "existing", id } })).data.company_id, id)
  assert.equal((await applicationAction(joinedPath, "invite", managerA, {})).data.email, joinedEmail)
  assert.equal((await call(`/admin/portal/companies/${id}`, { token: managerA })).data.company.company_location, review.company.location)
  const accept = body => call("/portal/invitations/accept", { method: "POST", body })
  const password = "Test-only-" + randomUUID()
  assert.equal((await accept({ token: old.data.token, password })).status, 400)
  assert.equal((await accept({ token: current.data.token, password, email: "changed@example.test" })).status, 400)
  assert.equal((await call("/auth/customer/emailpass/register", { method: "POST", body: { email: `bypass-${randomUUID()}@example.test`, password } })).status, 403)
  const results = await Promise.all([accept({ token: current.data.token, password }), accept({ token: current.data.token, password })])
  assert.deepEqual(results.map(r => r.status).sort(), [201, 400])
  assert.equal((await accept({ token: current.data.token, password })).status, 400)
  const conflict = await call("/portal/applications", { method: "POST", body: application })
  assert.equal(conflict.status, 409)
  assert.equal(conflict.data.code, "EMAIL_REGISTERED")
  const customer = await login(email, password, "customer")
  assert.equal((await call("/portal/me", { token: customer })).status, 200)
  const key = await call("/admin/api-keys", { method: "POST", token: admin, body: { title: "Admission test", type: "publishable" } })
  assert.equal(key.status, 200)
  const channel = await call("/admin/sales-channels", { method: "POST", token: admin, body: { name: `Admission test ${randomUUID()}` } })
  assert.equal(channel.status, 200)
  const linked = await call(`/admin/api-keys/${key.data.api_key.id}/sales-channels`, {
    method: "POST", token: admin, body: { add: [channel.data.sales_channel.id] } })
  assert.equal(linked.status, 200)
  assert.equal((await call("/store/products", { key: key.data.api_key.token })).status, 401)
  const unapproved = await login(fixtures.unapproved.email, fixtures.unapproved.password, "customer")
  assert.equal((await call("/store/products", { key: key.data.api_key.token, token: unapproved })).status, 403)
  assert.equal((await call("/store/products", { key: key.data.api_key.token, token: customer })).status, 200)
  assert.equal((await call("/store/carts", { method: "POST", body: {}, key: key.data.api_key.token, token: customer })).status, 403,
    "Default checkout is unavailable until the documented manager-confirmed order flow exists")

  assert.equal((await call("/portal/orders", { token: customer })).status, 200)
  assert.equal((await call("/portal/orders", { token: unapproved })).status, 403)
  const product = await call("/admin/products", { method: "POST", token: admin, body: {
    title: "Order request fixture", handle: `order-request-fixture-${randomUUID()}`, status: "published",
    options: [{ title: "Size", values: ["One", "Two", "No RUB"] }],
    variants: [{ title: "One", manage_inventory: false, options: { Size: "One" },
      prices: [{ currency_code: "rub", amount: 125.5 }] },
    { title: "Two", manage_inventory: false, options: { Size: "Two" },
      prices: [{ currency_code: "rub", amount: 42 }] },
    { title: "No RUB", manage_inventory: false, options: { Size: "No RUB" },
      prices: [{ currency_code: "usd", amount: 10 }] }],
  } })
  assert.equal(product.status, 200)
  const variant_id = product.data.product.variants.find(item => item.title === "One").id
  const productId = product.data.product.id
  const catalogPath = "/portal/catalog"
  assert.equal((await call(catalogPath)).status, 401)
  assert.equal((await call(catalogPath, { token: unapproved })).status, 403)
  assert.equal((await call(catalogPath, { token: admin })).status, 401)
  assert.equal((await call(`${catalogPath}?limit=0`, { token: customer })).status, 400)
  const book = await call(`${catalogPath}?limit=100`, { token: customer })
  assert.equal(book.status, 200)
  assert.equal(book.headers.get("cache-control"), "no-store")
  assert.equal(book.data.currency_code, "rub")
  assert.ok(!book.data.products.some(item => item.handle === "pride-demo-product"))
  const testCatalogPosition = book.data.products.findIndex(item => item.id === productId)
  assert.ok(testCatalogPosition >= 0)
  const catalogProduct = book.data.products[testCatalogPosition]
  assert.equal(catalogProduct.variants.find(item => item.id === variant_id).unit_amount_kopecks, 12550)
  const unavailable = catalogProduct.variants.find(item => item.title === "No RUB")
  assert.equal(unavailable.unit_amount_kopecks, null)
  const catalogPage = () => call(`${catalogPath}?limit=1&offset=${testCatalogPosition}`, { token: customer })
  const firstCatalogPage = await catalogPage()
  assert.equal(firstCatalogPage.status, 200)
  assert.deepEqual(firstCatalogPage.data.products, [catalogProduct])
  assert.equal(firstCatalogPage.data.count, book.data.count)
  const pastLast = await call(`${catalogPath}?offset=${book.data.count}`, { token: customer })
  assert.equal(pastLast.status, 200)
  assert.deepEqual(pastLast.data.products, [])
  assert.equal(pastLast.data.count, book.data.count)
  const staffCatalogPath = `/admin/portal/catalog?limit=1&offset=${testCatalogPosition}`
  const staffCatalog = await call(staffCatalogPath, { token: managerB })
  assert.equal(staffCatalog.status, 200)
  assert.equal(staffCatalog.headers.get("cache-control"), "no-store")
  assert.deepEqual(staffCatalog.data, firstCatalogPage.data)
  assert.equal((await call(staffCatalogPath, { token: admin })).status, 200)
  assert.equal((await call(staffCatalogPath, { token: customer })).status, 401)
  assert.equal((await call(staffCatalogPath)).status, 401)
  const addedVariant = staffCatalog.data.products[0].variants.find(item => item.title === "Two").id
  const requestKey = randomUUID()
  const submit = (items, request_id = requestKey) => call("/portal/orders", {
    method: "POST", token: customer, body: { request_id, items },
  })
  assert.equal((await submit([{ variant_id: unavailable.id, quantity: 1 }])).status, 400)
  assert.equal((await submit([{ variant_id, quantity: 2, unit_price: 1 }])).status, 400)
  const draft = await call("/admin/products?handle=pride-demo-product&fields=*variants", { token: admin })
  assert.equal((await submit([{ variant_id: draft.data.products[0].variants[0].id, quantity: 1 }])).status, 400)
  const duplicates = await Promise.all([submit([{ variant_id, quantity: 1200 }]), submit([{ variant_id, quantity: 1200 }])])
  assert.deepEqual(duplicates.map(result => result.status).sort(), [200, 201])
  const order = duplicates.find(result => result.status === 201)
  assert.equal(order.status, 201)
  assert.equal(duplicates[0].data.order.id, duplicates[1].data.order.id)
  assert.equal(order.data.order.items[0].unit_amount_kopecks, 12550)
  assert.equal(order.data.order.total_kopecks, 15060000)
  const repeated = await submit([{ variant_id, quantity: 1200 }])
  assert.equal(repeated.data.order.id, order.data.order.id)
  assert.ok(Number.isInteger(repeated.data.order.order_number))
  assert.equal((await submit([{ variant_id, quantity: 3 }])).status, 409)
  const changePrice = amount => call(`/admin/products/${productId}/variants/${variant_id}`, {
    method: "POST", token: admin, body: { prices: [{ currency_code: "rub", amount }] },
  })
  assert.equal((await changePrice(149999.99)).status, 200)
  const belowMinimum = await submit([{ variant_id, quantity: 1 }], randomUUID())
  assert.equal(belowMinimum.status, 400)
  assert.match(belowMinimum.data.message, /Minimum request amount/)
  const updatedPrice = await changePrice(150)
  assert.equal(updatedPrice.status, 200, "Administrator changes the portal price")
  const refreshedCatalog = await catalogPage()
  assert.equal(refreshedCatalog.status, 200)
  assert.equal(refreshedCatalog.data.products[0].variants.find(item => item.id === variant_id).unit_amount_kopecks, 15000)
  const newer = await submit([{ variant_id, quantity: 1000 }], randomUUID())
  assert.equal(newer.status, 201)
  assert.equal(newer.data.order.total_kopecks, 15000000)
  assert.equal((await submit([{ variant_id, quantity: 1200 }])).data.order.total_kopecks, 15060000)
  const detail = `/admin/portal/orders/${order.data.order.id}`
  const chatPath = `/portal/orders/${order.data.order.id}/messages`
  const mark = (name, token) => call(detail + "/" + name, { method: "POST", token })
  const submittedChat = await call(chatPath, { token: customer })
  assert.equal(submittedChat.status, 200)
  assert.deepEqual(submittedChat.data.messages, [])
  assert.equal((await mark("pay", managerB)).status, 409)
  assert.equal((await mark("documents-sent", managerB)).status, 409)
  for (const token of [managerA, managerB, employeeToken]) {
    const list = await call("/admin/portal/orders", { token })
    assert.equal(list.status, 200)
    assert.ok(list.data.orders.some(item => item.id === order.data.order.id))
    assert.equal((await call(detail, { token })).status, 200)
  }
  assert.equal((await call(detail, { token: admin })).status, 200)
  const confirm = token => call(detail + "/confirm", { method: "POST", token })
  const additions = [{ variant_id, quantity: 1 }, { variant_id: addedVariant, quantity: 2 }]
  const propose = (token, items = additions, path = detail) => call(path + "/proposal", {
    method: "POST", token, body: { items },
  })
  const decide = (id, decision, token = customer) => call(`/portal/orders/${id}/proposal`, {
    method: "POST", token, body: { decision },
  })
  assert.equal((await propose(managerB, [{ variant_id, quantity: 0 }])).status, 400)
  const proposal = await propose(managerB)
  assert.equal(proposal.status, 200)
  assert.equal(proposal.data.order.proposal.author_id, fixtures.managers[1].user_id)
  assert.equal(proposal.data.order.proposal.total_kopecks, 20950)
  assert.equal(proposal.data.order.effective_total_kopecks, 15060000)
  assert.deepEqual((await propose(managerB)).data.order.proposal, proposal.data.order.proposal)
  assert.equal((await propose(managerB, [{ variant_id, quantity: 2 }])).status, 409)
  assert.equal((await confirm(managerA)).status, 409)
  assert.equal((await decide(order.data.order.id, "accept", unapproved)).status, 403)
  const teammateEmail = `buyer-${randomUUID()}@example.test`
  const pendingEmail = `pending-${randomUUID()}@example.test`
  const pendingInvite = await action("invite", managerB, { email: pendingEmail })
  assert.equal(pendingInvite.status, 200)
  const oldTeammateInvite = await action("invite", managerB, { email: teammateEmail })
  assert.equal(oldTeammateInvite.status, 200)
  assert.equal((await action("invite", managerB, { email: teammateEmail })).status, 409)
  const teammateInvite = await action("invite", managerB, { email: teammateEmail, replace: true })
  assert.equal(teammateInvite.status, 200)
  assert.equal((await accept({ token: teammateInvite.data.token, password })).status, 201)
  assert.equal((await accept({ token: oldTeammateInvite.data.token, password })).status, 400)
  assert.equal((await accept({ token: pendingInvite.data.token, password })).status, 201)
  const teammate = await login(teammateEmail, password, "customer")
  const preferences = "/portal/notifications"
  assert.equal((await call("/admin/portal/notifications", { token: admin })).status, 403)
  assert.equal((await call(preferences, { token: teammate, method: "POST",
    body: { all_orders: true, muted: ["paid"] } })).status, 200)
  assert.deepEqual((await call(preferences, { token: customer })).data, { all_orders: false, muted: [] })
  const ownProfile = await call("/portal/me?contact=1", { token: customer })
  assert.deepEqual(ownProfile.data.contact, { full_name: review.full_name, phone: review.phone, position: review.position })
  assert.equal(ownProfile.data.company.company_location, review.company.location)
  const teammateProfile = await call("/portal/me?contact=1", { token: teammate })
  assert.equal(teammateProfile.data.contact, null)
  assert.equal(teammateProfile.data.company.phone, undefined)
  assert.equal(teammateProfile.data.company.id, id)
  assert.equal(teammateProfile.data.email, teammateEmail, "Account shows the current buyer's email")
  const team = await call(`/admin/portal/companies/${id}/members`, { token: managerB })
  assert.equal(team.status, 200)
  const member = team.data.members.find(item => item.email === teammateEmail)
  assert.equal(member.status, "active")
  assert.equal((await call(`/portal/orders/${order.data.order.id}`, { token: teammate })).status, 200)
  assert.deepEqual((await call(chatPath, { token: teammate })).data.messages, (await call(chatPath, { token: customer })).data.messages)
  const decision = await Promise.all([
    decide(order.data.order.id, "accept", teammate), decide(order.data.order.id, "accept"),
  ])
  assert.deepEqual(decision.map(result => result.status), [200, 200])
  assert.deepEqual(decision[0].data.order.proposal, decision[1].data.order.proposal)
  assert.equal(decision[0].data.order.total_kopecks, 15060000)
  assert.equal(decision[0].data.order.effective_total_kopecks, 15080950)
  assert.equal(decision[0].data.order.effective_items.find(item => item.variant_id === variant_id).quantity, 1201)
  assert.equal((await decide(order.data.order.id, "reject")).status, 409)
  const rejectedPath = `/admin/portal/orders/${newer.data.order.id}`
  assert.equal((await propose(managerB, additions, rejectedPath)).status, 200)
  const rejectedProposal = await decide(newer.data.order.id, "reject")
  assert.equal(rejectedProposal.status, 200)
  assert.equal(rejectedProposal.data.order.effective_total_kopecks, 15000000)
  assert.equal((await call(rejectedPath + "/confirm", { method: "POST", token: managerB })).status, 200)
  assert.equal((await call(rejectedPath + "/pay", { method: "POST", token: managerB })).status, 200)
  const raceOrder = await submit([{ variant_id, quantity: 1000 }], randomUUID())
  assert.equal(raceOrder.status, 201)
  const raceId = raceOrder.data.order.id
  assert.equal((await propose(managerB, additions, `/admin/portal/orders/${raceId}`)).status, 200)
  const competing = await Promise.all([decide(raceId, "accept"), decide(raceId, "reject")])
  assert.deepEqual(competing.map(result => result.status).sort(), [200, 409])
  const confirmations = await Promise.all([confirm(managerA), confirm(employeeToken)])
  const confirmedBy = confirmations[0].data.order.confirmed_by
  assert.ok([fixtures.managers[0].user_id, employee.user_id].includes(confirmedBy))
  for (const result of confirmations) {
    assert.equal(result.status, 200)
    assert.equal(result.data.order.status, "confirmed")
    assert.equal(result.data.order.confirmed_by, confirmedBy)
  }
  assert.equal(confirmations[0].data.order.confirmed_at, confirmations[1].data.order.confirmed_at)
  const customerOrder = await call(`/portal/orders/${order.data.order.id}`, { token: customer })
  assert.equal(customerOrder.data.order.status, "confirmed")
  const repeatedConfirmation = await confirm(managerB)
  assert.equal(repeatedConfirmation.status, 200)
  assert.equal(repeatedConfirmation.data.order.confirmed_by, confirmedBy)
  assert.equal(repeatedConfirmation.data.order.confirmed_at, confirmations[0].data.order.confirmed_at)
  const created = await call(chatPath, { token: customer })
  assert.equal(created.status, 200)
  assert.deepEqual(created.data.messages.map(message => message.text), [
    `Заказ ${order.data.order.id}: Заказ создан`,
  ])
  assert.equal((await call(chatPath, { token: unapproved })).status, 403)
  const staffHistory = (await call(detail + "/messages", { token: managerB })).data.messages
  const confirmedByEmail = confirmedBy === fixtures.managers[0].user_id ? fixtures.managers[0].email : employee.email
  assert.equal(staffHistory[0].author_email.toLowerCase(), confirmedByEmail.toLowerCase())
  assert.deepEqual(staffHistory.map(({ author_email, ...message }) => message), created.data.messages)
  assert.equal((await mark("ship", managerA)).status, 409)
  assert.equal((await mark("pay", admin)).status, 403)
  assert.equal((await mark("documents-sent", managerA)).status, 200)
  const payments = await Promise.all([mark("pay", managerA), mark("pay", managerA)])
  for (const result of payments) {
    assert.equal(result.status, 200)
    assert.equal(result.data.order.status_label, "Оплачен")
    assert.equal(result.data.order.paid_by, fixtures.managers[0].user_id)
    assert.equal(result.data.order.proposal.author_id, fixtures.managers[1].user_id)
    assert.equal(result.data.order.effective_total_kopecks, 15080950)
  }
  assert.equal((await mark("ship", employeeToken)).data.order.status_label, "Отправлен")
  const active = await call("/portal/orders?view=active", { token: customer })
  const shipped = active.data.orders.find(row => row.id === order.data.order.id)
  assert.equal(shipped.order_number, repeated.data.order.order_number)
  assert.notEqual(shipped.order_number, active.data.orders.find(row => row.id === newer.data.order.id).order_number)
  assert.equal(shipped.effective_items.find(item => item.variant_id === variant_id).quantity, 1201)
  assert.equal((await call("/portal/orders?view=archive", { token: customer })).data.count, 0)
  assert.equal((await mark("pay", managerA)).data.order.status, "shipped")
  assert.equal((await mark("documents-sent", managerA)).status, 200)
  const messages = (await call(chatPath, { token: customer })).data.messages
  assert.deepEqual(messages.filter(message => message.kind === "status").map(message => message.status),
    ["confirmed", "paid", "shipped"])
  assert.deepEqual(messages.filter(message => message.kind === "status").map(message => message.actor_id),
    [confirmedBy, fixtures.managers[0].user_id, employee.user_id])
  assert.equal(messages.filter(message => message.kind === "documents_sent").length, 1)
  assert.equal(new Set(messages.map(message => message.id)).size, 4)
  const staffMessages = (await call(detail + "/messages", { token: managerA })).data.messages
  assert.deepEqual(staffMessages.map(({ author_email, ...message }) => message), messages)
  const customerChat = "/portal/chat"
  const managerChat = `/admin/portal/companies/${id}/chat`
  assert.equal((await call(customerChat)).status, 401)
  assert.equal((await call(customerChat, { token: unapproved })).status, 403)
  assert.equal((await call(managerChat, { token: admin })).status, 403)
  assert.equal((await call(managerChat, { token: managerB })).status, 200)
  const post = (path, token, body) => call(path, { method: "POST", token, body })
  const question = { request_id: randomUUID(), text: "Когда удобно обсудить доставку?" }
  assert.equal((await post(customerChat, customer, { ...question, text: "   " })).status, 400)
  assert.equal((await post(customerChat, customer, { ...question, text: "text\u0000" })).status, 400)
  assert.equal((await post(customerChat, customer, { ...question, order_id: "por_missing" })).status, 404)
  const posted = await Promise.all([post(customerChat, customer, question), post(customerChat, customer, question)])
  assert.deepEqual(posted.map(result => result.status).sort(), [200, 201])
  assert.equal(posted[0].data.message.id, posted[1].data.message.id)
  assert.equal((await post(customerChat, customer, { ...question, text: "Другой текст" })).status, 409)
  const reply = await post(managerChat, managerA, {
    request_id: randomUUID(), order_id: order.data.order.id, text: "Обсудим этот заказ завтра.",
  })
  assert.equal(reply.status, 201)
  assert.equal(reply.data.message.actor_id, fixtures.managers[0].user_id)
  const customerFiles = customerChat + "/attachments"
  const managerFiles = managerChat + "/attachments"
  const pdf = Buffer.from("%PDF-1.7\n%" + "a".repeat(18_000) + "\n%%EOF\n")
  const payload = { request_id: randomUUID(), order_id: order.data.order.id,
    filename: "Документ.pdf", content_base64: pdf.toString("base64") }
  assert.equal((await post(customerFiles, undefined, payload)).status, 401)
  assert.equal((await post(managerFiles, admin, payload)).status, 403)
  assert.equal((await post(customerFiles, customer, { ...payload, filename: "../unsafe.pdf" })).status, 400)
  assert.equal((await post(customerFiles, customer, { ...payload, content_base64: "aGVsbG8=" })).status, 400)
  const largePdf = Buffer.from("%PDF-1.7\n%" + "a".repeat(10 * 1024 * 1024) + "\n%%EOF\n").toString("base64")
  assert.equal((await post(customerFiles, customer, { ...payload, content_base64: largePdf })).status, 400)
  assert.equal((await post(customerFiles, customer, { ...payload, order_id: "por_missing" })).status, 404)
  const uploaded = await post(managerFiles, managerA, payload)
  assert.equal(uploaded.status, 201)
  const fileMessage = uploaded.data.message
  assert.equal(fileMessage.kind, "attachment")
  assert.deepEqual(fileMessage.attachment, { filename: payload.filename, size: pdf.length, content_type: "application/pdf" })
  assert.ok(!JSON.stringify(fileMessage).includes(payload.content_base64))
  const retryFile = await post(managerFiles, managerA, payload)
  assert.equal(retryFile.status, 200)
  assert.deepEqual(retryFile.data.message, fileMessage)
  assert.equal((await post(managerFiles, managerA, { ...payload, filename: "changed.pdf" })).status, 409)
  const changedPdf = Buffer.from(pdf)
  changedPdf[20] = "b".charCodeAt(0)
  assert.equal((await post(managerFiles, managerA, { ...payload, content_base64: changedPdf.toString("base64") })).status, 409)
  const queryFile = "?message_id=" + fileMessage.id
  assert.equal((await call(customerFiles + queryFile)).status, 401)
  const download = await call(customerFiles + queryFile, { token: customer })
  assert.equal(download.status, 200)
  assert.equal(download.headers.get("cache-control"), "no-store")
  assert.equal(download.headers.get("x-content-type-options"), "nosniff")
  assert.match(download.headers.get("content-disposition"), /^attachment;/)
  assert.deepEqual(download.data, pdf)
  const jpeg = "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q=="
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAALSURBVBhXY2BABwAAEgABp3qZbgAAAABJRU5ErkJggg=="
  const photo = { request_id: randomUUID(), filename: "Товар.JPEG", content_base64: jpeg }
  const photoUpload = await post(customerFiles, customer, photo)
  assert.equal(photoUpload.status, 201, "Customer can attach a JPEG without an order")
  const photoMessage = photoUpload.data.message
  assert.equal(photoMessage.order_id, null)
  assert.deepEqual(photoMessage.attachment, { filename: photo.filename, size: Buffer.from(jpeg, "base64").length, content_type: "image/jpeg" })
  const screenshot = { request_id: randomUUID(), filename: "Маркировка.png", content_base64: png,
    order_id: order.data.order.id, text: "Маркировка коробки" }
  const screenshotUpload = await post(managerFiles, managerA, screenshot)
  assert.equal(screenshotUpload.status, 201)
  const screenshotMessage = screenshotUpload.data.message
  assert.equal(screenshotMessage.text, screenshot.text)
  assert.deepEqual(screenshotMessage.attachment, { filename: screenshot.filename, size: Buffer.from(png, "base64").length, content_type: "image/png" })
  const screenshotRetry = await post(managerFiles, managerA, screenshot)
  assert.equal(screenshotRetry.status, 200)
  assert.deepEqual(screenshotRetry.data.message, screenshotMessage)
  const changedPng = Buffer.from(png, "base64")
  const secondJpeg = Buffer.from(jpeg, "base64")
  secondJpeg[15] = 72
  assert.equal((await post(customerFiles, customer, { ...photo, content_base64: secondJpeg.toString("base64") })).status, 409)
  assert.equal((await post(customerFiles, customer, { ...photo, filename: "photo.png" })).status, 400)
  assert.equal((await post(customerFiles, customer, { ...photo, filename: "photo.svg" })).status, 400)
  const pngWithPadding = (size) => {
    const image = Buffer.from(png, "base64")
    const chunk = Buffer.alloc(size - image.length, "a")
    chunk.writeUInt32BE(chunk.length - 12)
    chunk.write("tEXtNote\0", 4, "ascii")
    chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4)
    return Buffer.concat([image.subarray(0, -12), chunk, image.subarray(-12)]).toString("base64")
  }
  const tooLargePng = await post(customerFiles, customer, { ...screenshot, content_base64: pngWithPadding(10 * 1024 * 1024 + 1) })
  assert.equal(tooLargePng.status, 400)
  changedPng.writeUInt32BE(4097, 16)
  assert.equal((await post(customerFiles, customer, { ...screenshot, content_base64: changedPng.toString("base64") })).status, 400)
  const photoQuery = "?message_id=" + photoMessage.id
  const screenshotQuery = "?message_id=" + screenshotMessage.id
  for (const [path, token, query, mime, content] of [
    [managerFiles, managerA, photoQuery, "image/jpeg", jpeg],
    [customerFiles, customer, screenshotQuery, "image/png", png],
  ]) {
    const result = await call(path + query, { token })
    assert.equal(result.status, 200)
    assert.equal(result.headers.get("content-type"), mime)
    assert.equal(result.headers.get("cache-control"), "no-store")
    assert.match(result.headers.get("content-disposition"), /^attachment;/)
    assert.deepEqual(result.data, Buffer.from(content, "base64"))
  }
  const feed = await call(customerChat, { token: customer })
  assert.equal(feed.status, 200)
  assert.equal(feed.data.messages.filter(message => message.kind === "text").length, 2)
  assert.deepEqual(feed.data.messages.find(message => message.id === photoMessage.id),
    { ...photoMessage, attachments: [photoMessage.attachment], unread: false })
  assert.ok(!JSON.stringify(feed.data).includes(png))
  const filtered = customerChat + "?order_id=" + order.data.order.id
  const orderFeed = await call(filtered, { token: customer })
  assert.equal(orderFeed.status, 200)
  const notices = ["submitted", "proposal", "accepted"].map(event => `${order.data.order.id}:${event}`)
  assert.equal(orderFeed.data.messages.length, 10)
  assert.ok(orderFeed.data.messages.filter(m => notices.includes(m.id)).every(m => m.sender_type === "system"))
  assert.deepEqual(orderFeed.data.messages.find(message => message.id === screenshotMessage.id),
    { ...screenshotMessage, attachments: [screenshotMessage.attachment], unread: true })
  assert.deepEqual(orderFeed.data.messages.find(message => message.id === fileMessage.id),
    { ...fileMessage, attachments: [fileMessage.attachment], unread: true })
  assert.deepEqual(new Set(orderFeed.data.messages.map(message => message.id)),
    new Set([...notices, ...messages.map(message => message.id), reply.data.message.id, fileMessage.id, screenshotMessage.id]))
  const page = await call(filtered + "&limit=2&offset=1", { token: customer })
  assert.deepEqual(page.data.messages, orderFeed.data.messages.slice(1, 3))
  assert.equal(page.data.has_more, true)
  const coworkerView = await call(managerChat, { token: managerB })
  assert.equal(coworkerView.status, 200)
  assert.deepEqual(coworkerView.data.messages.map(({ author_email, ...message }) => message),
    feed.data.messages.map(message => ({
      ...message, unread: message.actor_id !== fixtures.managers[1].user_id,
      ...(message.sender_type === "manager" && { can_copy: message.actor_id === fixtures.managers[1].user_id, copies: [] }),
    })))
  assert.ok(coworkerView.data.messages.find(message => message.id === reply.data.message.id)?.author_email)
  for (const token of [managerA, managerB, employeeToken]) {
    assert.deepEqual((await call(managerFiles + queryFile, { token })).data, pdf)
    assert.deepEqual((await call(managerFiles + photoQuery, { token })).data, Buffer.from(jpeg, "base64"))
  }
  const continued = await post(managerChat, employeeToken, { ...question, request_id: randomUUID() })
  assert.equal(continued.status, 201)
  assert.equal(continued.data.message.actor_id, employee.user_id)
  const otherEmail = `chat-isolation-${randomUUID()}@example.test`
  const otherInn = testInn()
  assert.equal((await post("/portal/applications", undefined, { ...application, email: otherEmail, inn: otherInn })).status, 202)
  const otherPath = `/admin/portal/applications/${(await listFor(otherEmail)).data.applications[0].id}`
  const otherDecision = await applicationAction(otherPath, "decision", managerA, { ...review, inn: otherInn })
  assert.equal(otherDecision.status, 200)
  const otherCompanyPath = `/admin/portal/companies/${otherDecision.data.company_id}`
  const otherInvite = await applicationAction(otherPath, "invite", managerA, {})
  assert.equal(otherInvite.status, 200)
  const otherPassword = "Test-only-" + randomUUID()
  assert.equal((await accept({ token: otherInvite.data.token, password: otherPassword })).status, 201)
  const otherCustomer = await login(otherEmail, otherPassword, "customer")
  assert.equal((await call(`/portal/orders/${order.data.order.id}`, { token: otherCustomer })).status, 404)
  assert.equal((await call(chatPath, { token: otherCustomer })).status, 404)
  assert.equal((await call(customerFiles + queryFile, { token: otherCustomer })).status, 404)
  assert.equal((await call(customerFiles + screenshotQuery, { token: otherCustomer })).status, 404)
  assert.equal((await call(otherCompanyPath + "/chat/attachments" + screenshotQuery, { token: managerA })).status, 404)
  assert.equal((await call(otherCompanyPath + "/chat/attachments" + queryFile, { token: managerA })).status, 404)
  const foreignOrder = "order_id=" + order.data.order.id
  assert.equal((await call(customerChat + "?" + foreignOrder, { token: otherCustomer })).status, 404)
  assert.equal((await post(customerChat, otherCustomer, { ...question, order_id: order.data.order.id })).status, 404)
  assert.equal((await call(otherCompanyPath + "/chat?" + foreignOrder, { token: managerA })).status, 404)
  const otherFeed = await call(customerChat, { token: otherCustomer })
  assert.equal(otherFeed.status, 200)
  assert.deepEqual(otherFeed.data.messages, [])
  const ownPayload = { request_id: randomUUID(), filename: payload.filename,
    content_base64: payload.content_base64, text: "Файл от клиента" }
  const otherUpload = await post(customerFiles, otherCustomer, ownPayload)
  assert.equal(otherUpload.status, 201)
  assert.equal(otherUpload.data.message.text, ownPayload.text)
  assert.equal(otherUpload.data.message.order_id, null)
  assert.deepEqual((await call(otherCompanyPath + "/chat/attachments?message_id=" + otherUpload.data.message.id,
    { token: managerA })).data, pdf)
  const maxSizeImage = await post(customerFiles, otherCustomer, { ...ownPayload, request_id: randomUUID(),
    filename: "max.png", content_base64: pngWithPadding(10 * 1024 * 1024) })
  assert.equal(maxSizeImage.status, 201)
  assert.equal(maxSizeImage.data.message.attachment.size, 10 * 1024 * 1024)
  const workbook = readFileSync(resolve(__dirname, "fixtures/chat.xlsx"))
  const workbookMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  const xlsx = { filename: "Позиции.xlsx", content_base64: workbook.toString("base64") }
  const beforeInvalid = await call(customerChat, { token: customer })
  const zip = readFileSync(resolve(__dirname, "fixtures/chat.zip"))
  for (const invalidBytes of [zip, Buffer.alloc(10 * 1024 * 1024 + 1)]) {
    assert.equal((await post(customerFiles, customer, { ...xlsx, request_id: randomUUID(),
      content_base64: invalidBytes.toString("base64") })).status, 400)
  }
  assert.deepEqual((await call(customerChat, { token: customer })).data, beforeInvalid.data)
  for (const [uploadPath, sender, downloadPath, receiver, extra] of [
    [customerFiles, customer, managerFiles, managerB, { order_id: order.data.order.id, text: "Позиции заказа" }],
    [managerFiles, managerB, customerFiles, customer, {}],
  ]) {
    const sent = await post(uploadPath, sender, { ...xlsx, ...extra, request_id: randomUUID() })
    assert.equal(sent.status, 201)
    assert.equal(sent.data.message.order_id, extra.order_id ?? null)
    assert.equal(sent.data.message.text, extra.text ?? "")
    assert.deepEqual(sent.data.message.attachment, { filename: xlsx.filename, size: workbook.length, content_type: workbookMime })
    const query = "?message_id=" + sent.data.message.id
    const downloaded = await call(downloadPath + query, { token: receiver })
    assert.equal(downloaded.status, 200)
    assert.equal(downloaded.headers.get("content-type"), workbookMime)
    assert.deepEqual(downloaded.data, workbook)
    assert.equal((await call(customerFiles + query, { token: otherCustomer })).status, 404)
  }
  const subject = order.data.order.id
  await checkEvents(email, [["Заявка на сотрудничество получена", appPath.split("/").at(-1)],
    ["Заявка на сотрудничество получена", rejectedApplicationPath.split("/").at(-1)],
    ["Заявка на сотрудничество отклонена", rejectedApplicationPath.split("/").at(-1)],
    ["Заявка на сотрудничество одобрена", appPath.split("/").at(-1)],
    ["Заявка на заказ получена", subject], ["Новое дополнительное предложение", subject],
    ["Оплата получена", subject], ["Заказ отправлен", subject]])
  await checkEvents(teammateEmail, [["Заказ отправлен", subject], ["Оплата получена", subject, 0]])
  await checkEvents(fixtures.managers[1].email, [["Дополнительное предложение принято", subject]])
  await checkEvents(process.env.SMOKE_ADMIN_EMAIL, [["Заявка на заказ получена", subject, 0]])
  assert.equal((await action("disable-member", managerB, { member_id: member.id })).status, 200)
  await checkEvents(teammateEmail, [["Доступ к кабинету отключён"]])
  assert.equal((await call("/portal/me", { token: teammate })).status, 403)
  assert.equal((await call("/portal/orders", { token: teammate })).status, 403)
  assert.equal((await call("/portal/chat", { token: teammate })).status, 403)
  assert.equal((await call("/portal/me", { token: customer })).status, 200)
})

test("staff invitations preserve a live link until replacement, revoke it, and activate exactly once", async () => {
  const fixtures = JSON.parse(readFileSync(resolve(process.env.ADMISSION_FIXTURE_PATH ?? "../.tools/admission-fixtures.json"), "utf8"))
  const admin = await login(process.env.SMOKE_ADMIN_EMAIL, process.env.SMOKE_ADMIN_PASSWORD)
  const manager = await login(fixtures.managers[0].email, fixtures.managers[0].password)
  const email = `invite-staff-${randomUUID()}@example.test`
  const password = `Test-${randomUUID()}`
  const manage = (operation, extra = {}, token = admin) => call("/admin/portal/staff/invitations", {
    method: "POST", token, body: { email, operation, ...extra },
  })
  const accept = (token, confirmation = password) => call("/portal/staff-invitations/accept", {
    method: "POST", body: { token, first_name: "Test", last_name: "Manager", password, confirmation },
  })
  const preview = token => call("/portal/staff-invitations", { method: "POST", body: { token } })
  const version = ({ invitation_id, expires_at }) => ({ invitation_id, expires_at })

  assert.equal((await manage("issue", {}, manager)).status, 403)
  const issued = await manage("issue")
  assert.equal(issued.status, 200)
  assert.equal(issued.data.status, "pending")
  assert.match(issued.data.token, /^[a-f0-9]{64}$/)
  assert.deepEqual((await preview(issued.data.token)).data, { email })
  const expectedExpiry = Date.now() + 72 * 3600000
  assert.ok(Math.abs(Date.parse(issued.data.expires_at) - expectedExpiry) < 10000)
  const duplicate = await manage("issue")
  assert.deepEqual(duplicate.data, { email, status: "pending", ...version(issued.data) })
  assert.equal((await accept(issued.data.token, password + "different")).status, 400)

  await new Promise(resolve => setTimeout(resolve, 5))
  const replaced = await manage("replace", version(issued.data))
  assert.equal(replaced.status, 200)
  assert.ok(Date.parse(replaced.data.expires_at) > Date.parse(issued.data.expires_at))
  assert.equal((await manage("revoke", version(issued.data))).status, 400)
  assert.equal((await accept(issued.data.token)).status, 400)
  assert.equal((await manage("revoke", version(replaced.data))).data.status, "revoked")
  assert.equal((await manage("replace", version(replaced.data))).status, 400)
  assert.equal((await preview(replaced.data.token)).status, 400)
  assert.equal((await accept(replaced.data.token)).status, 400)

  const current = await manage("issue")
  await checkInvitationMail(email, "/staff/activate", current.data.token)
  const attempts = await Promise.all([accept(current.data.token), accept(current.data.token)])
  assert.deepEqual(attempts.map(result => result.status).sort(), [200, 400])
  const employee = await login(email, password)
  const profile = await call("/admin/users/me", { token: employee })
  assert.equal(profile.data.user.first_name, "Test")
  assert.equal(profile.data.user.last_name, "Manager")
  assert.equal((await call("/admin/portal/companies", { token: employee })).status, 200)
  assert.equal((await manage("issue")).data.status, "manager")
  await login(email, password)
})

test("password changes and both reset paths revoke old bearer and cookie sessions", { skip: !process.env.MAIL_TEST_API }, async () => {
  const fixtures = JSON.parse(readFileSync(resolve(process.env.ADMISSION_FIXTURE_PATH), "utf8"))
  const post = (path, body, token) => call(path, { method: "POST", body, token })
  const primary = await login(process.env.SMOKE_ADMIN_EMAIL, process.env.SMOKE_ADMIN_PASSWORD)
  const signInCookie = async token => {
    const response = await post("/auth/session", undefined, token)
    assert.equal(response.status, 200)
    return response.headers.get("set-cookie").split(";")[0]
  }
  const assertRevoked = async (path, token, cookie) => {
    assert.equal((await call(path, { token })).status, 401)
    assert.equal((await call(path, { cookie })).status, 401)
    assert.equal((await post("/auth/token/refresh", undefined, token)).status, 401)
    assert.equal((await post("/auth/session", undefined, token)).status, 401)
  }
  const request = (actor, email) => post("/portal/password/request", { actor, email })
  const staffPath = "/admin/portal/me"
  const clientPath = "/portal/me"
  const readInbox = async () => {
    const response = await fetch(`${process.env.MAIL_TEST_API}/api/v1/messages?limit=500`, { signal: AbortSignal.timeout(3000) })
    assert.ok(response.ok)
    return (await response.json()).messages ?? []
  }
  const sentTo = (messages, email) => messages.find(message => message.Subject === "Восстановление пароля Pride" && message.To.some(to => to.Address === email))
  const getMailToken = async email => {
    for (let attempt = 0; attempt < 30; attempt++) {
      const message = sentTo(await readInbox(), email)
      if (message) {
        const response = await fetch(`${process.env.MAIL_TEST_API}/api/v1/message/${message.ID}`, { signal: AbortSignal.timeout(3000) })
        const { Text } = await response.json()
        const [, fragment] = Text.match(/http:\/\/127\.0\.0\.1:3000\/reset-password#([^\s]+)/) ?? []
        assert.ok(fragment, "Reset message contains a link to Pride")
        return new URLSearchParams(fragment).get("token")
      }
      await new Promise(resolve => setTimeout(resolve, 300))
    }
    assert.fail("No password email arrived")
  }
  const emailResetCases = [[fixtures.approvedBuyer, "customer", clientPath], [fixtures.managers[0], "user", staffPath]]
  const admin = fixtures.recoveryAdmin
  for (const [account, actor, path] of [...emailResetCases, [admin, "user", staffPath]]) {
    const original = await login(account.email, account.password, actor)
    const cookie = await signInCookie(original)
    assert.equal((await post("/auth/token/refresh", undefined, original)).status, 200)
    assert.equal((await call(path, { cookie })).status, 200)
    const change = actor === "user" ? "/admin/portal/password/change" : "/portal/password/change"
    const password = `Change-${randomUUID()}`
    for (const current_password of ["incorrect", account.password]) {
      const response = await post(change, { current_password, password, confirmation: password }, original)
      assert.equal(response.status, current_password === account.password ? 204 : 400)
    }
    await assertRevoked(path, original, cookie)
    assert.equal((await post(`/auth/${actor}/emailpass`, { email: account.email, password: account.password })).status, 401)
    const active = await login(account.email, password, actor)
    assert.equal((await call(path, { token: active })).status, 200)
    const currentCookie = await signInCookie(active)
    let token
    if (account === admin) {
      assert.equal((await request("user", account.email)).status, 202)
      assert.equal((await post("/auth/user/emailpass/reset-password", { identifier: account.email })).status, 403)
      const issued = await post(`/admin/users/${account.user_id}/reset-password`, {}, primary)
      assert.equal(issued.status, 200)
      token = issued.data.token
    } else {
      assert.equal((await request(actor, account.email)).status, 202)
      token = await getMailToken(account.email)
    }
    const updated = `Reset-${randomUUID()}`
    assert.equal((await post(`/auth/${actor}/emailpass/update`, { password: updated }, token)).status, 200)
    assert.equal((await post(`/auth/${actor}/emailpass/update`, { password: updated }, token)).status, 401)
    await assertRevoked(path, active, currentCookie)
    assert.equal((await call(path, { token: await login(account.email, updated, actor) })).status, 200)
  }
  assert.equal((await request("user", "unknown@example.test")).status, 202)
  assert.equal((await request("customer", fixtures.unapproved.email)).status, 202)
  await checkEvents(fixtures.approvedBuyer.email, [["Пароль изменён", "", 2]])
  assert.equal(sentTo(await readInbox(), admin.email), undefined)
  assert.equal((await call(staffPath, { token: primary })).status, 200)
})
