const { test } = require("node:test")
const assert = require("node:assert/strict")

// Read-only checks against a running local server and its dedicated development DB.
const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:9000"
const origin = new URL(base)
assert.ok(["127.0.0.1", "localhost"].includes(origin.hostname), "Smoke checks require a loopback server")
assert.equal(origin.protocol, "http:")
assert.ok(!origin.username && !origin.password, "Do not put credentials in SMOKE_BASE_URL")

const request = (path, options = {}) => fetch(new URL(path, base), {
  ...options,
  redirect: "error",
  signal: AbortSignal.timeout(10000),
})

test("running backend protects admin catalog and returns one priced demo product after login", async () => {
  const { SMOKE_ADMIN_EMAIL: email, SMOKE_ADMIN_PASSWORD: password } = process.env
  assert.ok(email && password, "Set SMOKE_ADMIN_EMAIL and SMOKE_ADMIN_PASSWORD")

  const health = await request("/health")
  assert.equal(health.status, 200)
  await health.text()

  const anonymous = await request("/admin/products")
  assert.equal(anonymous.status, 401, "Anonymous callers must not read the admin catalog")
  await anonymous.text()

  const login = await request("/auth/user/emailpass", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  })
  assert.equal(login.status, 200, "Standard Medusa admin login must succeed")
  const { token } = await login.json()
  assert.equal(typeof token, "string")

  const session = await request("/auth/session", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  })
  assert.equal(session.status, 200)
  await session.text()
  const cookies = session.headers.getSetCookie()
  assert.ok(cookies.length, "Browser login must issue a session cookie on local HTTP")
  assert.ok(cookies.some(cookie => /;\s*HttpOnly/i.test(cookie)))
  assert.ok(cookies.every(cookie => !/;\s*Secure(?:;|$)/i.test(cookie)),
    "A local HTTP browser cannot use an HTTPS-only session")
  const cookie = cookies.map(value => value.split(";")[0]).join("; ")
  const me = await request("/admin/users/me", { headers: { cookie } })
  assert.equal(me.status, 200, "Admin panel must recognize the session without a bearer token")
  assert.equal((await me.json()).user.email, email)

  const logout = await request("/auth/session", { method: "DELETE", headers: { cookie } })
  assert.equal(logout.status, 200)
  await logout.text()
  const loggedOut = await request("/admin/users/me", { headers: { cookie } })
  assert.equal(loggedOut.status, 401, "Logout must invalidate the server-side session")
  await loggedOut.text()

  const response = await request("/admin/products?handle=pride-demo-product&fields=*variants,*variants.prices", {
    headers: { authorization: `Bearer ${token}` },
  })
  assert.equal(response.status, 200)
  const { products, count } = await response.json()
  assert.equal(count, 1, "Run seed twice; reruns must not duplicate the product")
  assert.equal(products.length, 1)
  assert.equal(products[0].status, "draft", "Demo data must remain unpublished")
  assert.equal(products[0].variants.length, 1)
  const variant = products[0].variants[0]
  assert.equal(variant.sku, "PRIDE-DEMO-001")
  assert.ok(variant.prices.some(price => price.currency_code === "rub" && Number(price.amount) === 1000),
    "Admin catalog must contain a RUB 1000 demonstration price")
  if (process.env.SMOKE_EXPECT_PRODUCT_ID) {
    assert.equal(products[0].id, process.env.SMOKE_EXPECT_PRODUCT_ID,
      "Product identity must survive seed reruns and infrastructure restarts")
  }
  console.log(`Demo product ID: ${products[0].id}`)
})
