import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

const frontend = process.env.FRONTEND_SMOKE_URL ?? "http://127.0.0.1:3000"
const backend = process.env.BACKEND_SMOKE_URL ?? "http://127.0.0.1:9000"
const fixturePath = process.env.FRONTEND_SMOKE_FIXTURE_PATH
const fixtures = fixturePath ? JSON.parse(readFileSync(fixturePath, "utf8")) : {}
const admin = { email: process.env.SMOKE_ADMIN_EMAIL, password: process.env.SMOKE_ADMIN_PASSWORD }
const manager = fixtures.managers?.[0] ?? { email: process.env.SMOKE_MANAGER_EMAIL, password: process.env.SMOKE_MANAGER_PASSWORD }
const buyer = fixtures.approvedBuyer ?? { email: process.env.SMOKE_BUYER_EMAIL, password: process.env.SMOKE_BUYER_PASSWORD }

if (process.env.CI === "true") {
  for (const [role, { email, password }] of Object.entries({ admin, manager, buyer })) {
    assert.ok(email && password, `Missing frontend smoke credentials for ${role}`)
  }
}

async function page(path, cookie) {
  const response = await fetch(new URL(path, frontend), {
    redirect: "manual",
    headers: cookie ? { Cookie: cookie } : {},
    signal: AbortSignal.timeout(20000),
  })
  return { status: response.status, location: response.headers.get("location"), text: await response.text() }
}

async function assertRedirect(path, login, response) {
  response ??= await page(path)
  if (response.location) {
    assert.ok([303, 307, 308].includes(response.status), path)
    assert.equal(new URL(response.location, frontend).pathname, login, path)
  } else {
    // A page with a loading boundary can send the redirect after streaming begins.
    assert.equal(response.status, 200, path)
    assert.ok(response.text.includes(`;${login};`) && response.text.includes("NEXT_REDIRECT"), path)
  }
}

async function cookieFor(role, email, password) {
  const response = await fetch(new URL(`/auth/${role}/emailpass`, backend), {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(20000),
  })
  assert.equal(response.status, 200, `Fixture login: ${role}`)
  const { token } = await response.json()
  assert.ok(typeof token === "string" && token.length, "Fixture must return a token")
  return `pride_${role}=${token}`
}

async function expectPage(path, heading, cookie) {
  const response = await page(path, cookie)
  assert.equal(response.status, 200, path)
  assert.ok(response.text.includes(heading), path)
  return response
}

async function publicCatalog() {
  const catalog = []
  let offset = 0
  do {
    const response = await fetch(new URL(`/portal/public-catalog?limit=100&offset=${offset}`, backend), {
      signal: AbortSignal.timeout(10000),
    })
    assert.equal(response.status, 200)
    const data = await response.json()
    catalog.push(...data.products)
    offset = data.next_offset
  } while (offset !== null)
  return catalog
}

async function buyerHasMissingVariants(cookie) {
  const publicIds = new Set((await publicCatalog()).flatMap(product => product.variants.map(variant => variant.id)))
  const token = cookie.slice("pride_customer=".length)
  for (let offset = 0; ; offset += 100) {
    const response = await fetch(new URL(`/portal/catalog?limit=100&offset=${offset}`, backend), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    })
    assert.equal(response.status, 200)
    const { products, count } = await response.json()
    if (products.some(product => product.variants.some(variant =>
      variant.unit_amount_kopecks !== null && !publicIds.has(variant.id)))) return true
    if (offset + 100 >= count) return false
  }
}

test("public pages work and protected pages redirect to the correct sign-in", async () => {
  const health = await fetch(new URL("/health", backend), { signal: AbortSignal.timeout(10000) })
  assert.equal(health.status, 200)
  const home = await expectPage("/", "Каталог товаров")
  assert.match(home.text, /class="pride-account[^"]*" href="\/login"/)
  assert.ok(home.text.includes('href="/products"'))
  assert.ok(home.text.includes('aria-label="Карта проезда"'))
  assert.ok(home.text.includes("Построить маршрут"))
  assert.doesNotMatch(home.text, /<iframe\b[^>]*map-widget/i)
  const products = await expectPage("/products", "Каталог товаров")
  const catalog = await publicCatalog()
  assert.equal((products.text.match(/class="pride-product-copy"/g) ?? []).length, catalog.length)
  assert.equal((products.text.match(/class="pride-product-hover"/g) ?? []).length,
    catalog.filter(product => product.images.length > 1).length)
  for (const product of catalog) {
    assert.ok(products.text.includes(`data-product-handle="${product.handle}"`), product.handle)
    assert.ok(products.text.includes(`href="/products/${encodeURIComponent(product.handle)}"`), product.handle)
  }
  const categories = new Map(catalog.flatMap(product => (product.categories ?? [])
    .map(category => [category.id, category])))
  const orderedCategories = [...categories.values()].sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))
  const categoryLinks = [...products.text.matchAll(/href="\/products\?category=([^"]+)"/g)]
  assert.deepEqual(categoryLinks.map(match => decodeURIComponent(match[1])), orderedCategories.map(category => category.id))
  for (const category of orderedCategories) {
    const url = `/products?category=${encodeURIComponent(category.id)}`
    const filtered = await expectPage(url, "Каталог товаров")
    assert.ok(filtered.text.includes(`href="${url}" aria-current="page"`) ||
      filtered.text.includes(`aria-current="page" href="${url}"`))
    const handles = [...filtered.text.matchAll(/data-product-handle="([^"]+)"/g)].map(match => match[1])
    assert.deepEqual(handles, catalog.filter(product => product.categories?.some(entry => entry.id === category.id))
      .map(product => product.handle))
  }
  if (catalog[0]) {
    const detail = await expectPage(`/products/${encodeURIComponent(catalog[0].handle)}`, "Регистрация")
    assert.ok(detail.text.includes('href="/apply"'))
    assert.ok(!detail.text.includes("pride-product-price"))
  }
  await expectPage("/apply", "Подключите компанию")
  await expectPage("/login", "Вход покупателя")
  await expectPage("/staff/login", "Вход для сотрудников")
  await assertRedirect("/catalog", "/products")
  for (const path of ["/account", "/cart", "/cart?tab=history", "/orders", "/chat"]) await assertRedirect(path, "/login")
  for (const path of ["/staff", "/staff/orders", "/staff/team"]) {
    await assertRedirect(path, "/staff/login")
  }
})

test("administrator can open staff management and the statistics page is retired", {
  skip: !admin.email || !admin.password,
}, async () => {
  const cookie = await cookieFor("user", admin.email, admin.password)
  const landing = await expectPage("/", "Личный кабинет (Администратор)", cookie)
  assert.match(landing.text, /class="pride-account[^"]*" href="\/staff"/)
  const home = await expectPage("/staff", "Заявки компаний", cookie)
  assert.ok(home.text.includes('href="/staff/team"') && !home.text.includes('href="/staff/statistics"'))
  await expectPage("/staff/team", "Портальные роли", cookie)
  await expectPage("/staff/orders", "Заказы покупателей", cookie)
  assert.equal((await page("/staff/statistics", cookie)).status, 404)
})

test("manager can open orders while administrative pages remain closed", {
  skip: !manager.email || !manager.password,
}, async () => {
  const cookie = await cookieFor("user", manager.email, manager.password)
  const landing = await expectPage("/", "Личный кабинет (Менеджер)", cookie)
  assert.match(landing.text, /class="pride-account[^"]*" href="\/staff"/)
  const home = await expectPage("/staff", "Заявки компаний", cookie)
  assert.ok(!home.text.includes('href="/staff/team"') && !home.text.includes('href="/staff/statistics"'))
  await expectPage("/staff/orders", "Заказы покупателей", cookie)
  assert.equal((await page("/staff/team", cookie)).status, 404)
  assert.equal((await page("/staff/statistics", cookie)).status, 404)
})

test("approved buyer can open the storefront, cart, company history and chat", {
  skip: !buyer.email || !buyer.password,
}, async () => {
  const cookie = await cookieFor("customer", buyer.email, buyer.password)
  const landing = await expectPage("/", "Личный кабинет", cookie)
  assert.match(landing.text, /class="pride-account[^"]*" href="\/account"/)
  assert.ok(landing.text.includes('href="/cart"'))
  const profile = await expectPage("/account", "Основная информация", cookie)
  assert.ok(profile.text.includes(buyer.email) && profile.text.includes("Последние заявки"))
  for (const link of ["/products", "/cart", "/orders", "/chat"]) {
    assert.ok(profile.text.includes(`href="${link}"`), link)
  }
  await expectPage("/products", "Каталог товаров", cookie)
  const missingVariants = await buyerHasMissingVariants(cookie)
  const legacy = await page("/catalog", cookie)
  if (missingVariants) {
    assert.equal(legacy.status, 200)
    assert.equal(legacy.location, null)
    assert.match(legacy.text, /Заявка на заказ/)
  } else {
    await assertRedirect("/catalog", "/products", legacy)
  }
  await expectPage("/cart", "Заявка на заказ", cookie)
  await assertRedirect("/cart?tab=history", "/orders", await page("/cart?tab=history", cookie))
  await expectPage("/orders", "Мои заказы", cookie)
  await expectPage("/chat", "Переписка компании", cookie)
})

