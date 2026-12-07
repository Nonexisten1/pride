require("ts-node/register/transpile-only")
const { test } = require("node:test")
const assert = require("node:assert/strict")
const { GET: getBuyer } = require("../src/api/portal/me/route.ts")
const { GET: getEmployee } = require("../src/api/admin/portal/me/route.ts")

async function profile(handler, authContext, service) {
  let body
  await handler({ auth_context: authContext, scope: { resolve: () => service } }, {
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
