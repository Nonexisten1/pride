import assert from "node:assert/strict"

const catalogUrl = new URL("portal/public-catalog?limit=20", process.env.STAGING_BACKEND_HEALTH_URL)
const catalog = await fetch(catalogUrl, { redirect: "error", signal: AbortSignal.timeout(10000) })
assert.equal(catalog.status, 200, "Public catalog status")
assert.match(catalog.headers.get("content-type") ?? "", /^application\/json\b/)
const { products, next_offset: nextOffset } = await catalog.json()
assert.ok(Array.isArray(products) && products.length <= 20, "Public catalog products")
assert.ok(nextOffset === null || nextOffset === 20, "Public catalog pagination")
for (const product of products) {
  assert.ok(product.id && product.handle && product.title, "Public product identity")
  assert.ok(Array.isArray(product.images) && product.images.length > 0, "Public product images")
  assert.ok(Array.isArray(product.variants) && product.variants.length > 0, "Public product variants")
  for (const variant of product.variants) {
    assert.ok(variant.sku && Number.isSafeInteger(variant.items_per_box) && variant.items_per_box > 0,
      "Public variant packaging")
    assert.ok(!["price", "prices", "price_set", "metadata"].some(key => Object.hasOwn(variant, key)),
      "Public variant excludes internal pricing and metadata")
  }
}

const accountUrl = new URL("/account", process.env.STAGING_FRONTEND_URL)
const loginUrl = new URL("/login", accountUrl)
const guest = await fetch(accountUrl, { redirect: "manual", signal: AbortSignal.timeout(10000) })
const location = guest.headers.get("location")
if (location) {
  assert.ok([303, 307, 308].includes(guest.status), "Guest redirect status")
  assert.equal(new URL(location, accountUrl).href, loginUrl.href)
} else {
  assert.equal(guest.status, 200, "Guest streaming response status")
  const body = await guest.text()
  assert.ok(body.includes("NEXT_REDIRECT") && body.includes(";/login;"), "Guest streaming login redirect")
}
console.log(`Public catalog returned ${products.length} products and guest account redirects to login`)
