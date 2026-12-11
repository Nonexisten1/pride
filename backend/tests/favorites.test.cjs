require("ts-node/register/transpile-only")
const assert = require("node:assert/strict")
const { test } = require("node:test")
const { Modules } = require("@medusajs/framework/utils")
const { GET, POST } = require("../src/api/portal/favorites/route.ts")

function fixture() {
  const members = new Map([
    ["buyer", { id: "pcmb_buyer", company_id: "company", favorite_product_ids: null }],
    ["colleague", { id: "pcmb_colleague", company_id: "company", favorite_product_ids: { product_ids: ["prod_other"] } }],
  ])
  const jobs = new Map()
  const controller = new AbortController()
  const locks = []
  const service = {
    listCompanyMembers: async ({ customer_id, disabled_at }) => {
      assert.equal(disabled_at, null)
      return members.has(customer_id) ? [members.get(customer_id)] : []
    },
    listCompanies: async ({ id, status }) => [{ id, status }],
    retrieveCompanyMember: async id => [...members.values()].find(member => member.id === id),
    updateCompanyMembers: async ({ id, favorite_product_ids }) => {
      const member = await service.retrieveCompanyMember(id)
      member.favorite_product_ids = { product_ids: [...favorite_product_ids.product_ids] }
    },
  }
  const modules = {
    admission: service,
    [Modules.LOCKING]: {
      execute: async (key, job) => {
        locks.push(key)
        const next = (jobs.get(key) ?? Promise.resolve()).then(() => job(controller.signal))
        jobs.set(key, next.catch(() => {}))
        return next
      },
    },
  }
  const call = (handler, body, actor_id = "buyer", actor_type = "customer") => handler({
    body, auth_context: { actor_id, actor_type },
    scope: { resolve: key => { assert.ok(modules[key], key); return modules[key] } },
  }, { json: result => result })
  return { call, locks, controller, members }
}

test("reads and mutates only the signed-in member's favorites, even within the same company", async () => {
  const { call } = fixture()
  assert.deepEqual(await call(GET), { product_ids: [] })
  assert.deepEqual(await call(POST, { operation: "set", product_id: "prod_1", favorite: true }), { product_ids: ["prod_1"] })
  assert.deepEqual(await call(POST, { operation: "set", product_id: "prod_1", favorite: true }), { product_ids: ["prod_1"] })
  assert.deepEqual(await call(POST, { operation: "set", product_id: "prod_1", favorite: false }), { product_ids: [] })
  assert.deepEqual(await call(GET, undefined, "colleague"), { product_ids: ["prod_other"] })
  await assert.rejects(call(GET, undefined, "unknown"), /Access denied/)
  await assert.rejects(call(POST, { operation: "merge", product_ids: ["prod_1"] }, "buyer", "user"), /Access denied/)
})

test("merges idempotently and serializes concurrent changes to the same member", async () => {
  const { call, locks } = fixture()
  await Promise.all([
    call(POST, { operation: "set", product_id: "prod_existing", favorite: true }),
    call(POST, { operation: "merge", product_ids: ["prod_existing", "prod_guest", "prod_guest"] }),
    call(POST, { operation: "set", product_id: "prod_recent", favorite: true }),
    call(POST, { operation: "merge", product_ids: ["prod_guest"] }),
  ])
  assert.deepEqual(await call(GET), { product_ids: ["prod_existing", "prod_guest", "prod_recent"] })
  assert.equal(locks.length, 4)
  assert.equal(new Set(locks).size, 1)
  assert.match(locks[0], /pcmb_buyer/)
})

test("rejects invalid input and a lost lock without saving anything", async () => {
  const { call, controller } = fixture()
  for (const body of [
    { operation: "merge", product_ids: ["prod_1"], member_id: "pcmb_colleague" },
    { operation: "merge", product_ids: ["/not-an-id"] },
    { operation: "set", product_id: "prod_1", favorite: "true" },
    { operation: "toggle", product_id: "prod_1" },
  ]) await assert.rejects(call(POST, body), /Invalid request fields/)
  controller.abort()
  await assert.rejects(call(POST, { operation: "merge", product_ids: ["prod_1"] }), { name: "AbortError" })
  assert.deepEqual(await call(GET), { product_ids: [] })
})

test("does not silently truncate an overflowing list or malformed stored data", async () => {
  const { call, members } = fixture()
  const member = members.get("buyer")
  member.favorite_product_ids = { product_ids: ["prod_1", null, "prod_1", 4, "bad id"] }
  assert.deepEqual(await call(GET), { product_ids: ["prod_1"] })
  const ids = Array.from({ length: 5000 }, (_, i) => `prod_${i}`)
  await assert.rejects(call(POST, { operation: "merge", product_ids: [...ids, "prod_extra"] }), /Invalid request fields/)
  member.favorite_product_ids = { product_ids: ids }
  await assert.rejects(call(POST, { operation: "set", product_id: "prod_extra", favorite: true }), /Too many favorites/)
  assert.deepEqual(await call(GET), { product_ids: ids })
})
