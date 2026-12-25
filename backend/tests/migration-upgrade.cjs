const assert = require("node:assert/strict")
const { randomUUID } = require("node:crypto")
const { readFileSync, writeFileSync } = require("node:fs")

const api = process.env.MIGRATION_API
assert.ok(/^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(api), "Migration checks require a local HTTP server")
const origin = new URL(api)

const fixture = JSON.parse(readFileSync(process.env.ADMISSION_FIXTURE_PATH, "utf8"))
const snapshotPath = process.env.MIGRATION_SNAPSHOT
const read = (path, token, status = 200) => request(path, { token, status })
const post = (path, body, token, status = 200) => request(path, { body, token, status })

async function request(path, { body, token, status }) {
  const response = await fetch(new URL(path, origin), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  })
  assert.equal(response.status, status, path)
  return response.json()
}

async function login(type, { email, password }) {
  assert.ok(email && password, "Expected synthetic account credentials")
  const { token } = await post(`/auth/${type}/emailpass`, { email, password })
  assert.ok(token, "Login must return a token")
  return token
}

function orderSnapshot({ id, company_id, status, total_kopecks, items }) {
  return {
    id, company_id, status, total_kopecks,
    items: items.map(({ variant_id, quantity, unit_amount_kopecks }) => ({
      variant_id, quantity, unit_amount_kopecks,
    })),
  }
}

async function main(mode) {
  assert.ok(["snapshot", "verify"].includes(mode), "Choose snapshot or verify")
  const [admin, manager, buyer] = await Promise.all([
    login("user", { email: process.env.SMOKE_ADMIN_EMAIL, password: process.env.SMOKE_ADMIN_PASSWORD }),
    login("user", fixture.managers[0]),
    login("customer", fixture.approvedBuyer),
  ])
  const { company } = await read("/portal/me", buyer)
  assert.equal(company.manager_id, fixture.managers[0].user_id)
  const { staff } = await read("/admin/portal/staff", admin)
  assert.equal(staff.find(member => member.user_id === company.manager_id)?.role, "manager")
  const companyPath = `/admin/portal/companies/${company.id}`
  await read(companyPath, manager)

  if (mode === "snapshot") {
    const catalog = await read("/portal/catalog?limit=100", buyer)
    const variant = catalog.products.flatMap(product => product.variants)
      .find(candidate => candidate.unit_amount_kopecks === 14999998)
    assert.ok(variant, "Expected the priced order fixture")
    const { order } = await post("/portal/orders", {
      request_id: randomUUID(), items: [{ variant_id: variant.id, quantity: 2 }],
    }, buyer, 201)
    const confirmed = await post(`/admin/portal/orders/${order.id}/confirm`, {}, manager)
    assert.equal(confirmed.order.status, "confirmed")
    const buyerEmail = `migration-buyer-${randomUUID()}@example.test`
    const buyerInvite = await post(companyPath + "/invite", { email: buyerEmail }, manager)
    let staffInvite
    if (process.env.MIGRATION_BASE_STAFF_INVITATIONS === "true") {
      staffInvite = await post("/admin/portal/staff/invitations", {
        email: `migration-manager-${randomUUID()}@example.test`, operation: "issue",
      }, admin)
      assert.equal(staffInvite.status, "pending")
    }
    writeFileSync(snapshotPath, JSON.stringify({
      order: orderSnapshot(confirmed.order), buyerInvite: { email: buyerEmail, token: buyerInvite.token }, staffInvite,
    }), { mode: 0o600 })
    console.log("Created a confirmed order and pending invitations on the base revision")
    return
  }

  const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"))
  assert.equal(snapshot.order.company_id, company.id)
  for (const [prefix, token] of [["/portal/orders/", buyer], ["/admin/portal/orders/", manager]]) {
    const { order } = await read(prefix + snapshot.order.id, token)
    assert.deepEqual(orderSnapshot(order), snapshot.order)
    assert.ok(Number.isInteger(order.order_number) && order.order_number > 0)
    assert.equal(order.received_at, null)
  }
  const password = `Migration-${randomUUID()}`
  await post("/portal/invitations/accept", { token: snapshot.buyerInvite.token, password }, undefined, 201)
  const invitedBuyer = await login("customer", { email: snapshot.buyerInvite.email, password })
  assert.equal((await read("/portal/me", invitedBuyer)).company.id, company.id)

  if (snapshot.staffInvite) {
    const { email, token } = snapshot.staffInvite
    await post("/portal/staff-invitations/accept", {
      token, first_name: "Migration", last_name: "Manager", password, confirmation: password,
    })
    const activated = await login("user", { email, password })
    await read("/admin/portal/companies", activated)
    assert.equal((await post("/admin/portal/staff/invitations", { email, operation: "lookup" }, admin)).status, "manager")
  }
  console.log("Restored and upgraded database preserved logins, order and invitations")
}

main(process.argv[2]).catch(error => {
  console.error(error)
  process.exitCode = 1
})
