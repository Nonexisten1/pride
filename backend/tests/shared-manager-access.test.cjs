require("ts-node/register/transpile-only")
const { test } = require("node:test")
const assert = require("node:assert/strict")
const { Modules, ContainerRegistrationKeys } = require("@medusajs/framework/utils")
const { GET: listCompanies } = require("../src/api/admin/portal/companies/route.ts")
const { companyAction, acceptInvitation, scopedCompany } = require("../src/lib/admission.ts")
const { listOrders, readOrder, submitOrder, recordOrderAction, orderMessages } = require("../src/lib/order-requests.ts")
const { listChat } = require("../src/lib/company-chat.ts")

function fixture() {
  const company = {
    id: "company", status: "approved", email: "office@example.test",
    callback_from: new Date("2030-01-03T08:00:00Z"),
    callback_until: new Date("2030-01-03T09:00:00Z"),
  }
  const buyer = { id: "member", company_id: company.id, email: company.email }
  const order = {
    id: "order", company_id: company.id, status: "submitted", total_kopecks: 15000000,
    items: { lines: [{ variant_id: "variant", quantity: 1, unit_amount_kopecks: 15000000 }] },
  }
  const email = "manager@example.test"
  const service = {
    listStaffMembers: async ({ user_id }) => user_id === "unknown" ? [] : [{
      user_id, role: user_id === "admin" ? "administrator" : "manager",
    }],
    retrieveCompany: async id => { assert.equal(id, company.id); return company },
    listAndCountCompanies: async filter => {
      assert.deepEqual(filter, { email: company.email, status: "approved" })
      return [[company], 1]
    },
    listCompanies: async ({ id, status }) => [{ id, status }],
    listCompanyMembers: async filter => {
      if (filter.customer_id === "buyer" || filter.invitation_hash === buyer.invitation_hash && filter.invitation_hash) return [buyer]
      if (filter.customer_id === "other") return [{ company_id: "other-company" }]
      return []
    },
    retrieveCompanyMember: async () => buyer,
    updateCompanyMembers: async () => {},
    updateCompanies: async data => Object.assign(company, data),
    createCompanyMembers: async data => Object.assign(buyer, data),
    retrieveOrderRequest: async () => order,
    listOrderRequests: async ({ company_id }) => company_id === company.id ? [order] : [],
    listAndCountOrderRequests: async filter => {
      const orders = !filter.company_id || filter.company_id === company.id ? [order] : []
      return [orders, orders.length]
    },
    updateOrderRequests: async data => Object.assign(order, data),
  }
  const modules = {
    admission: service,
    [Modules.LOCKING]: { execute: async (_key, task) => task() },
    [Modules.AUTH]: { listProviderIdentities: async () => [], register: async () => ({ success: false }) },
    [Modules.USER]: {
      listUsers: async ({ id }) => {
        assert.deepEqual(id, ["manager"])
        return [{ id: "manager", email }]
      },
    },
    [ContainerRegistrationKeys.PG_CONNECTION]: Object.assign(table => {
      assert.equal(table, "portal_chat_delivery as d")
      const chain = { join: () => chain, whereNotNull: () => chain, whereIn: () => chain,
        select: () => chain, orderBy: async () => [{ message_id: "a", email: "buyer@example.test" }] }
      return chain
    }, {
      raw: async (sql, [actorId, reader, companyId]) => {
        if (sql.includes("portal_chat_audience")) {
          assert.equal(companyId, company.id)
          return { rows: [{ owner_id: "buyer" }] }
        }
        assert.equal(actorId, reader)
        assert.equal(companyId, company.id)
        return { rows: [
          { id: "a", actor_id: "manager", sender_type: "manager", text: "Hello" },
          { id: "b", actor_id: "buyer", sender_type: "customer", text: "Thanks" },
          { id: "c", actor_id: null, sender_type: "system", text: "Imported message" },
        ] }
      },
    }),
  }
  function req(id = "manager", actorType = "user") {
    return {
      auth_context: { actor_id: id, actor_type: actorType },
      scope: { resolve: key => { assert.ok(modules[key], key); return modules[key] } },
      params: { id: order.id }, query: {},
    }
  }
  return { company, order, email, req }
}

test("a manager can find an approved company and invite a buyer without an assignment", async () => {
  const { company, req } = fixture()
  const request = req()
  request.query.email = company.email
  await listCompanies(request, { json: result => assert.equal(result.companies[0].id, company.id) })
  assert.equal((await scopedCompany(request, company.id)).status, "approved")
  company.status = "pending"
  request.body = {}
  await assert.rejects(() => companyAction(request, company.id, "invite"), /must be approved/)
  company.status = "approved"
  request.body = {}
  const invite = await companyAction(request, company.id, "invite")
  assert.equal(invite.email, company.email)
  assert.match(invite.token, /^[a-f0-9]{64}$/)
  request.body = { token: invite.token, password: "example-test-password" }
  await assert.rejects(() => acceptInvitation(request), /Could not create account/)
})

test("managers share orders and history, while buyers remain scoped to their company", async () => {
  const { company, order, email, req } = fixture()
  const buyer = req("buyer", "customer")
  const other = req("other", "customer")
  for (const id of ["manager", "colleague"]) {
    assert.equal((await listOrders(req(id), true)).count, 1)
    assert.equal((await readOrder(req(id), true)).id, order.id)
  }
  await assert.rejects(() => listOrders(req("unknown"), true), /Access denied/)
  assert.equal((await listOrders(other, false)).count, 0)
  await assert.rejects(() => readOrder(other, false), /not found/)
  buyer.body = { request_id: "28d53b07-59e6-41f2-b693-8e41c966cc51", items: [{ variant_id: "variant", quantity: 1 }] }
  assert.equal((await submitOrder(buyer)).order.id, order.id)
  assert.deepEqual(await orderMessages(req(), true), [])
  await assert.rejects(() => recordOrderAction(req("admin"), "confirm"), /Access denied/)
  company.status = "rejected"
  await assert.rejects(() => recordOrderAction(req(), "confirm"), /not found/)
  company.status = "approved"
  assert.equal((await recordOrderAction(req(), "confirm")).confirmed_by, "manager")
  assert.equal((await recordOrderAction(req("colleague"), "confirm")).confirmed_by, "manager")
  assert.equal((await orderMessages(req("colleague"), true))[0].author_email, email)
  assert.equal((await orderMessages(buyer, false))[0].author_email, undefined)
})

test("shared chat lists employee authors only for staff", async () => {
  const { company, email, req } = fixture()
  const staff = req("colleague")
  staff.params.id = company.id
  assert.deepEqual((await listChat(staff, true)).messages.map(message => message.author_email),
    [email, undefined, undefined])
  const feed = await listChat(staff, true)
  assert.equal(feed.messages[0].copies[0].email, "buyer@example.test")
  assert.equal(feed.messages[0].can_copy, false)
  const buyer = await listChat(req("buyer", "customer"), false)
  assert.equal(buyer.recipients, undefined)
  assert.ok(buyer.messages.every(message => !message.author_email && !message.copies))
})

test('read routes bind the session, ignore supplied identities and keep mail status private', async () => {
  const customer = require('../src/api/portal/chat/read/route.ts')
  const manager = require('../src/api/admin/portal/companies/[id]/chat/read/route.ts')
  const { req, company } = fixture()
  for (const staff of [false, true]) {
    const request = staff ? req() : req('buyer', 'customer')
    const route = staff ? manager : customer
    request.params.id = company.id
    const id = request.auth_context.actor_id
    const db = request.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
    let unread = 1
    db.raw = async (sql, args) => {
      if (sql.includes('insert into portal_chat_read')) {
        assert.deepEqual(args, [id, company.id, id, ['reply']])
        unread = 0
      } else if (sql.includes('portal_mail_log')) {
        assert.ok(staff)
        assert.deepEqual(args, [company.id])
        return { rows: [{revision: 'changed'}] }
      } else assert.deepEqual(args, [id, id, company.id])
      return { rows: [{ unread }] }
    }
    const res = { setHeader: (name, value) => assert.equal(value, 'no-store'), json: result => {
      assert.equal(result.unread, unread)
      assert.equal(result.copies, staff ? 'changed' : undefined)
    } }
    await route.GET(request, res)
    request.body = { ids: ['reply'], actor_id: 'someone' }
    await assert.rejects(route.POST(request, res))
    request.body = { ids: ['reply'] }
    await route.POST(request, res)
    assert.equal(unread, 0)
  }
})

test('a manager repeat schedules one copy for an active company buyer and drops the pending digest', async () => {
  const { POST } = require('../src/api/admin/portal/companies/[id]/chat/copies/route.ts')
  const { req, company } = fixture()
  const request = req()
  request.params.id = company.id
  request.body = { id: 'm', recipients: ['buyer'], request_id: require('node:crypto').randomUUID() }
  const sent = []
  let obsolete = false
  let dropped = false
  const db = request.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  db.transaction = run => run(table => ({
    where(filter) {
      if (table === 'portal_chat_message') {
        assert.equal(filter.actor_id, 'manager')
        assert.equal(filter.company_id, company.id)
      }
      return this
    },
    forUpdate() { return this },
    first() {
      if (table === 'portal_chat_message') return {id:'m'}
      if (table === 'portal_obsolete_attachment') return obsolete ? {message_id:'m'} : undefined
      assert.equal(table, 'portal_chat_delivery')
      return sent.find(row => row.copy_request)
    },
    whereIn: (_, ids) => ids.includes('buyer') ? [{owner_id:'buyer', actor_id:'b', email:'member@example.test'}] : [],
    insert: row => sent.push(row),
    delete: () => { dropped = true },
  }))
  const response = { status(code) { assert.equal(code, 202); return this }, json: result => assert.ok(result.queued) }
  await POST(request, response)
  await POST(request, response)
  assert.equal(sent.length, 2)
  assert.equal(sent[0].email, 'member@example.test')
  assert.equal(sent[1].delivery_id, sent[0].id)
  assert.ok(dropped)
  obsolete = true
  request.body.request_id = require('node:crypto').randomUUID()
  await assert.rejects(POST(request, response), /Access denied/)
  obsolete = false
  request.body.recipients = ['foreign']
  await assert.rejects(POST(request, response))
})

test('managers cannot inspect or retry mail from the administrator log', async () => {
  const {GET, POST} = require('../src/api/admin/portal/mail-log/route.ts')
  const {req} = fixture()
  for (const route of [GET, POST]) await assert.rejects(route(req(), {}), /Access denied/)
})

test('document routes reject attempts to override the company or supply a storage key', async () => {
  const buyer = require('../src/api/portal/documents/route.ts')
  const manager = require('../src/api/admin/portal/companies/[id]/documents/route.ts')
  const {req,company} = fixture()
  for(const route of [buyer,manager]) {
    const request = route===buyer ? req('buyer','customer') : req()
    request.params.id=company.id
    request.query={company_id:'foreign'}
    await assert.rejects(route.GET(request,{}),error=>error.type==='invalid_data')
    if(route===manager) {
      request.body={action:'create',key:'foreign'}
      await assert.rejects(manager.POST(request,{}),error=>error.type==='invalid_data')
    }
  }
  assert.equal(buyer.POST,undefined)
})
