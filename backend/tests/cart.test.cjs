require('ts-node/register/transpile-only')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { ContainerRegistrationKeys, Modules } = require('@medusajs/framework/utils')
const { randomUUID } = require('node:crypto')
const { readCart, editCart } = require('../src/lib/cart')

function fixture() {
  const members = new Map(['first', 'second'].map(id => [id, { id, customer_id: id, company_id: 'company', cart_state: null }]))
  const orders = []
  const locks = []
  let stale = false
  const service = {
    listCompanyMembers: async ({ customer_id }) => members.has(customer_id) ? [members.get(customer_id)] : [],
    listCompanies: async () => [{ id: 'company' }],
    retrieveCompanyMember: async id => members.get(id),
    saveCartState: async (id, _previous, cart) => {
      if (stale) return false
      members.get(id).cart_state = cart
      return true
    },
    listOrderRequests: async ({ company_id, request_id }) => orders.filter(o => o.company_id === company_id && o.request_id === request_id),
    createCartOrder: async (id, _previous, cart, data) => {
      if (stale) return null
      const order = { ...data, status: 'submitted', id: `order-${orders.length}` }
      orders.push(order)
      members.get(id).cart_state = cart
      return order
    },
  }
  let available = true
  const scope = { resolve: key => ({
    admission: service,
    [Modules.LOCKING]: { execute: async (key, fn) => { locks.push(key); return fn() } },
    [ContainerRegistrationKeys.QUERY]: { graph: async () => ({ data: available ? [{
      id: 'box', title: 'box', product: { title: 'sponge', status: 'published', thumbnail: 'https://example.test/blue.png' },
      price_set: { prices: [{ amount: 1500, currency_code: 'rub', rules_count: 0 }] },
    }] : [] }) },
  })[key] }
  const req = (actor_id, body) => ({ scope, body, auth_context: { actor_id, actor_type: 'customer' } })
  const read = (who = 'first') => readCart(req(who))
  const edit = (body, who = 'first') => editCart(req(who, body))
  return { edit, read, req, orders, locks, stale: () => { stale = true }, unavailable: () => { available = false } }
}

const line = (quantity = 1) => ({ variant_id: 'box', quantity })
test('the cart saves current prices per box, isolates buyers and reports stale edits', async () => {
  const { read, edit, unavailable } = fixture()
  const start = await read()
  assert.deepEqual(start.items, [])
  const result = await edit({ action: 'edit', revision: start.revision, items: [line(3)] })
  assert.deepEqual(result.cart.items[0], { ...line(3), product_title: 'sponge', thumbnail: 'https://example.test/blue.png', variant_title: 'box', unit_amount_kopecks: 150000, available: true })
  assert.deepEqual((await read('second')).items, [])
  assert.equal((await edit({ action: 'edit', revision: start.revision, items: [] })).conflict, true)
  assert.equal((await read()).items[0].quantity, 3)
  await assert.rejects(edit({ action: 'edit', revision: result.cart.revision, items: [line(), line()] }))
  await assert.rejects(read('unknown'))
  unavailable()
  assert.equal((await read()).items[0].available, false)
  const empty = await edit({ action: 'edit', revision: result.cart.revision, items: [] })
  assert.deepEqual(empty.cart.items, [])
})

test('import preserves a nonempty cart, and cannot restore an imported draft after submission', async () => {
  const { read, edit, orders, locks } = fixture()
  const migration = { action: 'import', draft_id: randomUUID(), items: [line(100)] }
  const imported = await edit(migration)
  assert.equal(imported.imported, true)
  const notImported = await edit({ ...migration, draft_id: randomUUID(), items: [line(2)] })
  assert.equal(notImported.imported, false)
  assert.equal(notImported.import_processed, false)
  assert.equal(notImported.cart.items[0].quantity, 100)
  const sent = await edit({ action: 'submit', revision: imported.cart.revision })
  assert.equal(sent.order_id, 'order-0')
  assert.deepEqual(sent.cart.items, [])
  assert.ok(locks.includes("portal:company:company"))
  const replay = await edit(migration)
  assert.equal(replay.imported, false)
  assert.equal(replay.import_processed, true)
  const later = await edit({ action: 'edit', revision: sent.cart.revision, items: [line(2)] })
  const retried = await edit({ action: 'submit', revision: imported.cart.revision })
  assert.equal(retried.order_id, sent.order_id)
  assert.deepEqual(retried.cart, later.cart)
  assert.equal(orders.length, 1)
  await assert.rejects(edit({ action: 'submit', revision: later.cart.revision }))
  assert.equal((await read()).items[0].quantity, 2)
})

test('cart HTTP handlers return the current snapshot and require the customer session', async () => {
  const { req } = fixture()
  const { GET, POST } = require('../src/api/portal/cart/route')
  const { routes } = require('../src/api/middlewares').default
  assert.equal(routes.find(route => route.matcher === '/portal/cart').middlewares.length, 2)
  assert.equal(routes.find(route => route.matcher === '/portal/favorites').middlewares.length, 2)
  let response
  const res = { json: value => { response = value } }
  await GET(req('first'), res)
  const { revision } = response.cart
  await POST(req('first', { action: 'edit', revision, items: [line()] }), res)
  assert.equal(response.cart.items[0].quantity, 1)
})

test('a stale database revision prevents both cart edits and order creation', async () => {
  const { read, edit, stale, orders } = fixture()
  const { cart } = await edit({ action: 'edit', revision: (await read()).revision, items: [line(100)] })
  stale()
  assert.equal((await edit({ action: 'edit', revision: cart.revision, items: [] })).conflict, true)
  assert.equal((await edit({ action: 'submit', revision: cart.revision })).conflict, true)
  assert.equal(orders.length, 0)
  assert.equal((await read()).items[0].quantity, 100)
})

test('cart submission shares one database transaction and creates no order if the update loses the revision', async () => {
  const { default: Service } = require('../src/modules/admission/service')
  const calls = []
  let rowPresent = true
  const transactionManager = {
    execute: async (sql, params) => {
      calls.push('cart')
      assert.match(sql, /disabled_at is null/)
      assert.match(sql, /cart_state->>'revision' is not distinct from/)
      assert.deepEqual(params, ['{"items":[]}', 'buyer', 'previous'])
      return rowPresent ? [{ id: 'buyer' }] : []
    },
  }
  const service = Object.assign(Object.create(Service.prototype), {
    baseRepository_: { transaction: fn => fn(transactionManager) },
    createOrderRequests: async (order, context) => { calls.push('order'); assert.equal(context.transactionManager, transactionManager); return order },
  })
  const order = { request_id: 'request' }
  assert.equal(await service.createCartOrder('buyer', 'previous', { items: [] }, order), order)
  assert.deepEqual(calls, ['cart', 'order'])
  rowPresent = false
  assert.equal(await service.createCartOrder('buyer', 'previous', { items: [] }, order), null)
  assert.deepEqual(calls, ['cart', 'order', 'cart'])
})

test('the migration adds nullable storage without changing existing membership rows', async () => {
  const { Migration20261211120000: Migration } = require('../src/modules/admission/migrations/Migration20261211120000')
  const statements = []
  await Migration.prototype.up.call({ addSql: sql => statements.push(sql) })
  assert.equal(statements.length, 1)
  assert.match(statements[0], /add column cart_state jsonb, add column favorite_product_ids jsonb/)
  assert.doesNotMatch(statements[0], /not null/i)
})

test('favorites filter uses the current member and skips an empty catalog lookup', async () => {
  const { listCatalog } = require('../src/lib/portal-catalog')
  const { req } = fixture()
  const first = req('first')
  const member = await first.scope.resolve('admission').retrieveCompanyMember('first')
  member.favorite_product_ids = { product_ids: ['prod_a', 'prod_b'] }
  const filters = []
  const resolve = first.scope.resolve
  first.scope.resolve = key => key === ContainerRegistrationKeys.QUERY ? {
    graph: async query => { filters.push(query.filters); return { data: [], metadata: { count: 0 } } },
  } : resolve(key)
  for (const id of ['second', 'first']) {
    const result = await listCatalog({ ...req(id), query: { favorites: '1' } })
    assert.deepEqual(result.products, [])
  }
  assert.deepEqual(filters, [{ status: 'published', id: ['prod_a', 'prod_b'] }])
})
