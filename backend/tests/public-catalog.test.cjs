require("ts-node/register/transpile-only")
const { test } = require("node:test")
const assert = require("node:assert/strict")

function request(product, query = {}, count = 1) {
  let graphRequest
  const req = {
    query,
    scope: { resolve: () => ({
      graph: async input => {
        graphRequest = input
        return { data: [product], metadata: { count } }
      },
    }) },
  }
  return { req, graphRequest: () => graphRequest }
}

const readyProduct = {
  id: "prod_sponges",
  title: "Губки",
  handle: "sponges",
  description: null,
  status: "published",
  categories: [
    { id: "pcat_public", name: "Household", rank: 2, is_active: true, is_internal: false, parent_category_id: null },
    { id: "pcat_internal", name: "Internal", rank: 0, is_active: true, is_internal: true, parent_category_id: null },
    { id: "pcat_inactive", name: "Inactive", rank: 0, is_active: false, is_internal: false, parent_category_id: null },
    { id: "pcat_nested", name: "Nested", rank: 0, is_active: true, is_internal: false, parent_category_id: "pcat_public" },
  ],
  images: [
    { id: "img_b", url: "https://example.com/second.jpg", rank: 2 },
    { id: "img_a", url: "https://example.com/first.jpg", rank: 1, metadata: { alt: "Лицевая сторона" } },
    { id: "img_unsafe", url: "javascript:void(0)", rank: 0 },
  ],
  variants: [{
    id: "variant_mix",
    sku: "MIX-BOX",
    title: "Ассорти",
    metadata: { items_per_pack: 3, packs_per_box: 40, private_note: "supplier" },
    price_set: { prices: [{ currency_code: "rub", amount: 2400, rules_count: 0 }] },
  }],
}

test("public catalog returns gallery and box contents without private prices or metadata", async () => {
  const { GET } = require("../src/api/portal/public-catalog/route.ts")
  const { req, graphRequest } = request(readyProduct, { handle: "sponges" })
  let body
  await GET(req, { json: data => { body = data } })
  assert.deepEqual(graphRequest().filters, { status: "published", handle: "sponges" })
  assert.ok(graphRequest().fields.includes("categories.parent_category_id"))
  assert.deepEqual(body, {
    products: [{
      id: "prod_sponges", title: "Губки", handle: "sponges", description: null,
      categories: [{ id: "pcat_public", name: "Household", rank: 2 }],
      images: [
        { url: "https://example.com/first.jpg", alt: "Лицевая сторона" },
        { url: "https://example.com/second.jpg", alt: null },
      ],
      variants: [{
        id: "variant_mix", title: "Ассорти", sku: "MIX-BOX",
        items_per_pack: 3, packs_per_box: 40, items_per_box: 120,
      }],
    }],
    next_offset: null,
  })
})

const productPackaging = { items_per_pack: 1, packs_per_box: 40 }
const setPackaging = { items_per_pack: 5, packs_per_box: 8 }
const packagingOption = metadata => ({ id: "optval_packaging", value: "Набор", option: { title: "Фасовка" }, metadata })

test("public catalog resolves packaging for each variant both in the list and by handle", async () => {
  const { GET } = require("../src/api/portal/public-catalog/route.ts")
  const base = readyProduct.variants[0]
  const color = { id: "optval_color", value: "Цвет", option: { title: "Цвет" }, metadata: { items_per_pack: 99 } }
  const product = {
    ...readyProduct,
    metadata: productPackaging,
    variants: [
      { ...base, id: "red", metadata: {}, options: [color, packagingOption({})] },
      { ...base, id: "blue", metadata: null, options: [color] },
      { ...base, id: "set", metadata: { private_note: "supplier" }, options: [color, packagingOption(setPackaging)] },
      { ...base, id: "override", options: [packagingOption(setPackaging)] },
    ],
  }
  for (const filters of [{}, { handle: "sponges" }]) {
    const { req, graphRequest } = request(product, filters)
    let body
    await GET(req, { json: data => { body = data } })
    assert.deepEqual(graphRequest().filters, { status: "published", ...filters })
    for (const field of ["metadata", "variants.options.metadata", "variants.options.option.title"]) {
      assert.ok(graphRequest().fields.includes(field), field)
    }
    assert.deepEqual(body.products[0].variants.map(({ id, items_per_pack, packs_per_box, items_per_box }) =>
      [id, items_per_pack, packs_per_box, items_per_box]), [
      ["red", 1, 40, 40], ["blue", 1, 40, 40], ["set", 5, 8, 40], ["override", 3, 40, 120],
    ])
  }
})

test("public catalog hides the whole product when any variant cannot resolve a valid pair", async () => {
  const { listPublicCatalog } = require("../src/lib/portal-catalog.ts")
  const base = readyProduct.variants[0]
  const cases = [
    { fallback: null, options: [] },
    { metadata: { items_per_pack: 5 }, options: [packagingOption(setPackaging)] },
    { metadata: { items_per_pack: null, packs_per_box: null } },
    { options: [packagingOption({ packs_per_box: 8 })] },
    { options: [packagingOption({ items_per_pack: "5", packs_per_box: 8 })] },
    { fallback: { items_per_pack: 0, packs_per_box: 40 } },
    { fallback: { items_per_pack: Number.MAX_SAFE_INTEGER + 1, packs_per_box: 1 } },
    { fallback: { items_per_pack: Number.MAX_SAFE_INTEGER, packs_per_box: 2 } },
  ]
  for (const { fallback = productPackaging, metadata, options } of cases) {
    const product = { ...readyProduct, metadata: fallback,
      variants: [base, { ...base, id: "incomplete", metadata, options }] }
    assert.deepEqual((await listPublicCatalog(request(product, { handle: "sponges" }).req)).products, [])
  }
})

test("public catalog skips incomplete products and lets the caller continue to the next page", async () => {
  const { listPublicCatalog } = require("../src/lib/portal-catalog.ts")
  const variant = readyProduct.variants[0]
  for (const missing of [
    { metadata: { items_per_pack: 3.5, packs_per_box: 40 } },
    { price_set: undefined },
    { sku: " " },
  ]) {
    const { req } = request({ ...readyProduct, variants: [{ ...variant, ...missing }] }, { limit: "1" }, 2)
    assert.deepEqual(await listPublicCatalog(req), { products: [], next_offset: 1 })
  }
})

test("public catalog exposes the Medusa color option and safe variant images", async () => {
  const { listPublicCatalog } = require("../src/lib/portal-catalog.ts")
  const { req, graphRequest } = request({ ...readyProduct, variants: [{
    ...readyProduct.variants[0],
    options: [
      { id: "optval_size", value: "M", option: { title: "Размер" }, metadata: { hex: "#000000" } },
      { id: "optval_blue", value: "Синий", option: { title: "Цвет" }, metadata: { hex: "#0077AA", private: "hidden" } },
    ],
    images: [readyProduct.images[2], readyProduct.images[0]],
  }] })
  const { products: [product] } = await listPublicCatalog(req)
  assert.ok(graphRequest().fields.includes("variants.options.option.title"))
  assert.deepEqual(product.variants[0].color, { id: "optval_blue", label: "Синий", hex: "#0077AA" })
  assert.deepEqual(product.variants[0].images, [{ url: "https://example.com/second.jpg", alt: null }])
})

test("the private catalog can look up one published product by handle for its card", async () => {
  const { listCatalog } = require("../src/lib/portal-catalog.ts")
  const { req, graphRequest } = request(readyProduct, { handle: "sponges", limit: "1" })
  const result = await listCatalog(req)
  assert.deepEqual(graphRequest().filters, { status: "published", handle: "sponges" })
  assert.equal(result.products[0].variants[0].unit_amount_kopecks, 240000)
})
