require("ts-node/register/transpile-only")
const { test } = require("node:test")
const assert = require("node:assert/strict")
const { GET: getBuyer } = require("../src/api/portal/me/route.ts")
const { GET: getEmployee } = require("../src/api/admin/portal/me/route.ts")

async function profile(handler, authContext, service, query = {}) {
  let body
  await handler({ query, auth_context: authContext, scope: { resolve: () => service } }, {
    json(value) { body = value },
  })
  return body
}

test("the buyer profile returns the signed-in member's email and their approved company", async () => {
  const company = {
    id: "pco_company",
    email: "office@example.test",
    callback_from: new Date("2026-12-03T08:00:00Z"),
    callback_until: new Date("2026-12-03T09:00:00Z"),
  }
  const actor = { actor_type: "customer", actor_id: "buyer" }
  const service = {
    async listCompanyMembers(filters) {
      assert.deepEqual(filters, { customer_id: "buyer", disabled_at: null })
      return [{ id: "pcm_buyer", company_id: company.id, email: "buyer@example.test" }]
    },
    async listCompanies(filters) {
      assert.deepEqual(filters, { id: company.id, status: "approved" })
      return [company]
    },
  }
  const data = await profile(getBuyer, actor, service)
  assert.equal(data.company.id, company.id)
  assert.equal(data.member_id, "pcm_buyer")
  assert.equal(data.email, "buyer@example.test")
  await assert.rejects(() => profile(getBuyer, actor, { listCompanyMembers: async () => [] }), /Access denied/)
  await assert.rejects(() => profile(getBuyer, actor, { ...service, listCompanies: async () => [] }), /Access denied/)
})

test("the staff profile returns only the role of the authenticated portal employee", async () => {
  const actor = { actor_type: "user", actor_id: "staff" }
  const service = {
    async listStaffMembers(filters) {
      assert.deepEqual(filters, { user_id: "staff" })
      return [{ user_id: "staff", role: "manager" }]
    },
  }
  assert.deepEqual(await profile(getEmployee, actor, service), { role: "manager" })
  await assert.rejects(() => profile(getEmployee, actor, { listStaffMembers: async () => [] }), /Access denied/)
})

test("profile contact comes only from the current buyer's approved application at their company", async () => {
  const company = { id: "pco_a", company_name: "Workshop", email: "office@example.test", full_name: "Office",
    phone: "123456789", position: "Owner", callback_from: new Date(), callback_until: new Date() }
  const member = { id: "pcmb_a", email: "buyer@example.test", company_id: company.id }
  let reviewed = { full_name: "Buyer", phone: "987654321", position: "Buyer", inn: "original" }
  const expected = { full_name: "Buyer", phone: "987654321", position: "Buyer" }
  const service = Object.assign(table => {
    assert.equal(table, "portal_application")
    return { select: () => ({ where: filter => {
      assert.deepEqual(filter, { company_id: company.id, email: member.email, status: "approved" })
      return { first: async () => reviewed && { reviewed } }
    } }) }
  }, { listCompanyMembers: async () => [member], listCompanies: async () => [company] })
  const read = () => profile(getBuyer, { actor_type: "customer", actor_id: "buyer" }, service, { contact: "1" })
  const data = await read()
  assert.deepEqual(data.contact, expected)
  assert.doesNotMatch(JSON.stringify(data), /Office|office@example|123456789/)
  reviewed = null
  assert.equal((await read()).contact, null)
  member.email = company.email
  assert.deepEqual((await read()).contact, { full_name: "Office", phone: "123456789", position: "Owner" })
})
