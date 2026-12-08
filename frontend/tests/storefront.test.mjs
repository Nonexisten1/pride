import assert from "node:assert/strict"
import { afterAll, afterEach, beforeEach, mock, test } from "bun:test"
import { Window } from "happy-dom"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"

const cookies = new Map()
const responses = new Map()
const requests = []
const window = new Window()
const document = window.document
const globals = { window, document, localStorage: window.localStorage, sessionStorage: window.sessionStorage, IS_REACT_ACT_ENVIRONMENT: true }
const originals = Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)])
let root

mock.module("server-only", () => ({}))
mock.module("next/headers", () => ({
  cookies: async () => ({ get: name => cookies.has(name) ? { value: cookies.get(name) } : undefined }),
}))
mock.module("next/navigation", () => ({
  redirect: path => { throw new Error(`redirect ${path}`) },
  notFound: () => { throw new Error("not found") },
}))
mock.module("next/font/local", () => ({ default: ({ variable }) => ({ variable }) }))
mock.module("next/link", () => ({
  default: ({ children, href, className, "aria-current": current }) => createElement("a", {
    className,
    "aria-current": current,
    href: typeof href === "string" ? href : `${href.pathname}?${new URLSearchParams(href.query)}`,
  }, children),
}))
mock.module("next/image", () => ({
  default: ({ src, alt, className }) => createElement("img", { src, alt, className }),
}))
mock.module("../src/app/actions", () => ({ logout: mock() }))
mock.module("../src/app/forms", () => ({ Feedback: () => null }))
mock.module("../src/app/home-banner", () => ({ HomeBanner: () => null }))
mock.module("../src/app/home-map", () => ({ HomeMap: () => null }))

const { default: Account } = await import("../src/app/account/page")
const { default: Catalog } = await import("../src/app/catalog/page")
const { AddLine, OrderDraft } = await import("../src/app/catalog/draft")
const { default: Home } = await import("../src/app/page")
const { default: Layout } = await import("../src/app/layout")
const { default: Orders } = await import("../src/app/orders/page")
const { PrideSite } = await import("../src/app/pride-site")
const { default: Products } = await import("../src/app/products/page")
const { default: ProductPage } = await import("../src/app/products/[handle]/page")
const { ProductDetails } = await import("../src/app/products/[handle]/product-details")
const { orderDraftKeys } = await import("../src/lib/order-draft-key")
const { placeOrder } = await import("../src/app/order-actions")

const company = { company_name: "Мастерская", company_location: "Пенза" }
const profile = { company, email: "buyer@example.test", member_id: "pcm_buyer" }
const product = {
  id: "p1",
  handle: "губка",
  title: "Губка",
  description: "Для посуды",
  images: [{ url: "https://example.test/first.png", alt: null }, { url: "https://example.test/second.png", alt: "Второй ракурс" }],
  variants: [
    { id: "v1", title: "Синяя", sku: "BLUE", items_per_pack: 2, items_per_box: 10 },
    { id: "v2", title: "Белая", sku: "WHITE", items_per_pack: 3, items_per_box: 12 },
  ],
}
const productPath = "/portal/public-catalog?handle=%D0%B3%D1%83%D0%B1%D0%BA%D0%B0&limit=1"
const order = {
  id: "o1", created_at: "2026-12-02T09:00:00Z", status_label: "Заказ создан",
  effective_total_kopecks: 15000000, proposal: { status: "pending" },
}

function respond(path, data, status = 200) {
  responses.set(path, { data, status })
}

beforeEach(() => {
  responses.clear()
  cookies.clear()
  requests.length = 0
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
  window.sessionStorage.clear()
  window.localStorage.clear()
  globalThis.fetch = mock(async (target, options) => {
    const url = new URL(target)
    const path = url.pathname + url.search
    requests.push([path, options.headers.Authorization])
    const response = responses.get(path)
    assert.ok(response, `Unexpected request for ${path}`)
    if (response instanceof Error) throw response
    return Response.json(response.data, { status: response.status })
  })
})

const realFetch = globalThis.fetch
afterEach(async () => {
  if (root) await act(() => root.unmount())
  root = undefined
  globalThis.fetch = realFetch
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
})
afterAll(() => window.happyDOM.close())

async function renderSite(element) {
  const transition = await PrideSite(element.props)
  return renderToStaticMarkup(transition.props.children)
}

test("the public header routes visitors, buyers, managers and administrators by verified session", async () => {
  const home = Home()
  async function accountLink() {
    document.body.innerHTML = await renderSite(home)
    const link = document.querySelector(".pride-account")
    return [link.getAttribute("href"), link.textContent]
  }
  assert.deepEqual(await accountLink(), ["/login", "Личный кабинет"])
  assert.equal(requests.length, 0)

  cookies.set("pride_customer", "buyer")
  respond("/portal/me", profile)
  assert.deepEqual(await accountLink(), ["/account", "Личный кабинетМастерская"])
  assert.deepEqual(requests.at(-1), ["/portal/me", "Bearer buyer"])

  cookies.set("pride_user", "staff")
  respond("/admin/portal/me", { role: "manager" })
  assert.deepEqual(await accountLink(), ["/staff", "Личный кабинет (Менеджер)"])
  assert.deepEqual(requests.at(-1), ["/admin/portal/me", "Bearer staff"])
  respond("/admin/portal/me", { role: "administrator" })
  assert.deepEqual(await accountLink(), ["/staff", "Личный кабинет (Администратор)"])
  respond("/admin/portal/me", {}, 403)
  assert.deepEqual(await accountLink(), ["/account", "Личный кабинетМастерская"])
  respond("/portal/me", {}, 503)
  assert.deepEqual(await accountLink(), ["/login", "Личный кабинет"])
  respond("/portal/me", {}, 400)
  await assert.rejects(() => renderSite(home), /Portal returned 400/)
})

test("the account and order history show the buyer's orders and keep profile navigation on temporary failure", async () => {
  await assert.rejects(Account, /redirect \/login/)
  cookies.set("pride_customer", "buyer")
  respond("/portal/me", profile)
  respond("/portal/orders?limit=5", { orders: [order] })
  const account = renderToStaticMarkup(await Account())
  assert.match(account, /buyer@example\.test/)
  assert.match(account, /href="\/orders\/o1".*Ожидает решения по предложению/)
  assert.match(account, /href="\/chat"/)

  respond("/portal/orders?limit=30&offset=0", { orders: [{ ...order, proposal: null }], count: 1 })
  const history = renderToStaticMarkup(await Orders({ searchParams: Promise.resolve({}) }))
  assert.match(history, /href="\/orders\/o1"/)
  assert.doesNotMatch(history, /Ожидает решения/)
  assert.match(renderToStaticMarkup(Layout({ children: "Кабинет" })), /href="\/account"/)

  respond("/portal/orders?limit=5", { orders: [] })
  assert.match(renderToStaticMarkup(await Account()), /У компании пока нет заявок/)
  responses.set("/portal/orders?limit=5", new TypeError("fetch failed"))
  assert.match(renderToStaticMarkup(await Account()), /buyer@example\.test.*Последние заявки временно недоступны/)
  respond("/portal/orders?limit=5", {}, 400)
  await assert.rejects(Account, /Portal returned 400/)
  respond("/portal/orders?limit=5", { orders: [] })
  respond("/portal/me", {}, 401)
  await assert.rejects(Account, /redirect \/login/)
})

test("the storefront lists, sorts and filters products across catalog pages", async () => {
  const renderCatalog = async category => renderSite(await Products({ searchParams: Promise.resolve({ category }) }))
  respond("/portal/public-catalog?limit=100&offset=0", { products: [], next_offset: null })
  const empty = await renderCatalog()
  assert.match(empty, /В каталоге пока нет опубликованных товаров/)
  assert.doesNotMatch(empty, /pride-product-categories/)

  const household = { id: "household", name: "Хозяйственные", rank: 0 }
  const automotive = { id: "automotive", name: "Автомобильные", rank: 1 }
  respond("/portal/public-catalog?limit=100&offset=0", {
    products: [{ ...product, categories: [automotive, household] }],
    next_offset: 100,
  })
  respond("/portal/public-catalog?limit=100&offset=100", {
    products: [
      { ...product, id: "p2", handle: "cloth", images: product.images.slice(0, 1), description: null, categories: [household] },
      { ...product, id: "p3", handle: "without-category", images: product.images.slice(0, 1) },
    ],
    next_offset: null,
  })
  const html = await renderCatalog()
  assert.match(html, /href="\/products\/%D0%B3%D1%83%D0%B1%D0%BA%D0%B0"/)
  assert.match(html, /href="\/products\/cloth"/)
  assert.equal((html.match(/class="pride-product-hover"/g) ?? []).length, 1)

  const cards = () => [...document.querySelectorAll("[data-product-handle]")].map(card => card.dataset.productHandle)
  document.body.innerHTML = html
  const tabs = [...document.querySelectorAll(".pride-product-categories a")]
  assert.deepEqual(tabs.map(tab => tab.textContent), ["Хозяйственные", "Автомобильные"])
  assert.deepEqual(cards(), [product.handle, "cloth", "without-category"])

  document.body.innerHTML = await renderCatalog(new URL(tabs[0].href, "https://example.test").searchParams.get("category"))
  assert.equal(document.querySelector('.pride-product-categories [aria-current="page"]').textContent, "Хозяйственные")
  assert.deepEqual(cards(), [product.handle, "cloth"])
  document.body.innerHTML = await renderCatalog("automotive")
  assert.deepEqual(cards(), [product.handle])
  const allProducts = document.querySelector('.pride-product-breadcrumbs a[href="/products"]')
  assert.equal(allProducts.textContent, "Все товары")
  assert.equal(allProducts.hasAttribute("aria-current"), false)

  document.body.innerHTML = await renderCatalog("removed")
  assert.deepEqual(cards(), [product.handle, "cloth", "without-category"])
  assert.equal(document.querySelector('.pride-product-breadcrumbs [aria-current="page"]').textContent, "Все товары")
})

test("the product page keeps prices private and adds only approved catalog variants to the draft", async () => {
  const page = (handle = product.handle) => ProductPage({ params: Promise.resolve({ handle }) })
  await assert.rejects(() => page(""), /not found/)
  await assert.rejects(() => page("x".repeat(201)), /not found/)
  assert.equal(requests.length, 0)
  respond(productPath, { products: [] })
  await assert.rejects(page, /not found/)
  respond(productPath, { products: [product] })

  const guest = await renderSite(await page())
  assert.match(guest, /href="\/apply".*Регистрация/)
  assert.doesNotMatch(guest, /pride-product-price/)
  assert.match(guest, /href="#contacts".*Связаться с менеджером/)
  cookies.set("pride_customer", "buyer")
  respond("/portal/me", profile)
  const privatePath = productPath.replace("public-catalog", "catalog")
  respond(privatePath, {}, 403)
  assert.match(await renderSite(await page()), /Регистрация/)
  respond(privatePath, {}, 500)
  await assert.rejects(page, /Portal returned 500/)
  respond(privatePath, { products: [] })
  assert.match(await renderSite(await page()), /Недоступно для заказа/)
  respond(privatePath, { products: [{ id: "p1", variants: [{ id: "v1", unit_amount_kopecks: 45000 }] }] })
  const buyer = await renderSite(await page())
  assert.match(buyer, /450.*за коробку/)
  assert.match(buyer, /В корзину: Губка · Синяя/)
  assert.doesNotMatch(buyer, /Регистрация/)

  respond("/portal/catalog?limit=30&offset=0", { products: [], count: 0 })
  assert.match(renderToStaticMarkup(await Catalog({ searchParams: Promise.resolve({}) })), /Заявка на заказ/)
  assert.match(orderDraftKeys("buyer", "token").legacyKey, /^pride-draft:[a-f0-9]{64}$/)
  assert.equal(orderDraftKeys("buyer", "old").storageKey, orderDraftKeys("buyer", "new").storageKey)
  assert.notEqual(orderDraftKeys("buyer", "token").storageKey, orderDraftKeys("other", "token").storageKey)
})

test("the gallery and variant selection update the image and the line added to the draft", async () => {
  root = createRoot(document.body)
  const { storageKey } = orderDraftKeys("buyer", "token")
  const render = (details, prices) => act(() => root.render(createElement(OrderDraft, {
    storageKey, summaryAfterProducts: true,
  }, createElement(ProductDetails, { product: details, prices }))))
  await render(product, { v1: null, v2: 45000 })
  assert.equal(document.querySelector("#order-draft"), null)
  assert.match(document.body.textContent, /Недоступно для заказа/)
  assert.equal(document.querySelector(".pride-product-detail-photo img").alt, "Губка")
  await act(() => document.querySelector('[aria-label="Второй ракурс"]').click())
  assert.equal(document.querySelector(".pride-product-detail-photo img").alt, "Второй ракурс")
  const select = document.querySelector("select")
  await act(() => {
    select.value = "1"
    select.dispatchEvent(new window.Event("change", { bubbles: true }))
  })
  assert.match(document.querySelector(".pride-product-specs").textContent, /WHITE/)
  await act(() => document.querySelector("button.pride-product-order").click())
  await act(() => document.querySelector("button.pride-product-order").click())
  assert.match(document.querySelector("#order-draft").textContent, /Губка · Белая/)
  assert.deepEqual(JSON.parse(window.localStorage.getItem(storageKey)).items.map(item => [item.variant_id, item.quantity]), [["v2", 2]])
  await act(() => document.querySelector('button[aria-label^="Убрать"]').click())
  assert.equal(window.localStorage.getItem(storageKey), null)
  assert.equal(document.querySelector("#order-draft"), null)

  await render({ ...product, variants: product.variants.slice(0, 1), images: product.images.slice(0, 1), description: null }, null)
  assert.equal(document.querySelector("select"), null)
  assert.equal(document.querySelector(".pride-product-detail-photo img").alt, "Губка")
  assert.equal(document.querySelector("a.pride-product-order").getAttribute("href"), "/apply")
})

test("the portal draft retains its original button and prevents quantities above the limit", async () => {
  const line = { variant_id: "v1", variant_title: "Синяя", product_title: "Губка", unit_amount_kopecks: 45000, quantity: 10000 }
  window.sessionStorage.setItem("old-session", JSON.stringify({ id: "d1", items: [line] }))
  root = createRoot(document.body)
  await act(() => root.render(createElement(OrderDraft, { storageKey: "draft", legacyKey: "old-session" }, createElement(AddLine, { line }))))
  const add = document.querySelector('button[aria-label^="Добавить"]')
  assert.equal(add.className, "secondary")
  assert.equal(add.disabled, true)
  assert.equal(window.sessionStorage.getItem("old-session"), null)
  assert.equal(JSON.parse(window.localStorage.getItem("draft")).items[0].quantity, 10000)
  assert.equal(document.body.firstElementChild.id, "order-draft")
})

test("color swatches open the first photo specific to the color and select its order line", async () => {
  const blue = { url: "https://example.test/blue.png", alt: "Синяя губка" }
  const blueSide = { url: "https://example.test/blue-side.png", alt: "Синяя губка сбоку" }
  const white = { url: "https://example.test/white.png", alt: "Белая губка" }
  const common = product.images[0]
  const details = { ...product, variants: [
    { ...product.variants[0], color: { id: "blue", label: "Синий", hex: "#0077AA" }, images: [common, blue, blueSide] },
    { ...product.variants[1], color: { id: "white", label: "Белый", hex: null }, images: [common, white] },
    { ...product.variants[0], id: "v3", color: { id: "red", label: "Красный", hex: null } },
  ] }
  root = createRoot(document.body)
  await act(() => root.render(createElement(OrderDraft, { storageKey: "colors" },
    createElement(ProductDetails, { product: details, prices: { v1: 45000, v2: 62000 } }))))

  const click = label => act(() => document.querySelector(`button[aria-label="${label}"]`).click())
  const expectPhoto = url => {
    assert.equal(document.querySelector(".pride-product-detail-photo img").getAttribute("src"), url)
    const active = document.querySelectorAll('.pride-product-thumbnails [aria-pressed="true"] img')
    assert.deepEqual([...active].map(img => img.getAttribute("src")), [url])
  }
  assert.equal(document.querySelector('[aria-label="Синий"]').getAttribute("aria-pressed"), "true")
  expectPhoto(blue.url)
  assert.deepEqual([...document.querySelectorAll(".pride-product-thumbnails img")].map(img => img.getAttribute("src")),
    [common.url, blue.url, blueSide.url])
  await click("Синяя губка сбоку")
  expectPhoto(blueSide.url)
  await click("Белый")
  assert.equal(document.querySelector('[aria-label="Белый"]').getAttribute("aria-pressed"), "true")
  expectPhoto(white.url)
  assert.match(document.querySelector(".pride-product-price").textContent, /620/)
  assert.match(document.querySelector(".pride-product-specs").textContent, /WHITE.*Белый/)
  await act(() => document.querySelector("button.pride-product-order").click())
  assert.equal(JSON.parse(window.localStorage.getItem("colors")).items[0].variant_id, "v2")

  await click("Красный")
  expectPhoto(common.url)
  await click("Второй ракурс")
  expectPhoto(product.images[1].url)
  await click("Синий")
  expectPhoto(blue.url)
  await click("Фото 1")
  expectPhoto(common.url)
})

test("legacy carts in different tabs retain distinct items without duplicating copied quantities", async () => {
  const line = { variant_id: "v1", variant_title: "Синяя", product_title: "Губка", unit_amount_kopecks: 45000, quantity: 2 }
  const other = { ...line, variant_id: "v2", variant_title: "Белая", quantity: 1 }
  window.localStorage.setItem("draft", JSON.stringify({ id: "first-tab", items: [line] }))
  window.sessionStorage.setItem("old-session", JSON.stringify({ id: "second-tab", items: [{ ...line, quantity: 3 }, other] }))
  root = createRoot(document.body)
  await act(() => root.render(createElement(OrderDraft, { storageKey: "draft", legacyKey: "old-session" })))
  const { id, items } = JSON.parse(window.localStorage.getItem("draft"))
  assert.notEqual(id, "first-tab")
  assert.deepEqual(items.map(item => [item.variant_id, item.quantity]), [["v1", 3], ["v2", 1]])
  assert.equal(window.sessionStorage.getItem("old-session"), null)
})

test("an order draft from a different buyer does not create an order after a session change", async () => {
  const form = new FormData()
  form.set("draft", JSON.stringify({ request_id: "draft-id", items: [{ variant_id: "v1", quantity: 1 }] }))
  cookies.set("pride_customer", "other-session")
  respond("/portal/me", { ...profile, member_id: "pcm_other" })
  const { storageKey } = orderDraftKeys(profile.member_id, "old-session")
  assert.match((await placeOrder(storageKey, {}, form)).error, /Обновите страницу/)
  assert.deepEqual(requests, [["/portal/me", "Bearer other-session"]])

  const { storageKey: currentKey } = orderDraftKeys("pcm_other", "other-session")
  respond("/portal/orders", { order })
  assert.deepEqual(await placeOrder(currentKey, {}, form), { orderId: order.id })
})
