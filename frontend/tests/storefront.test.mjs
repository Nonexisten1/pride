import assert from "node:assert/strict"
import { afterAll, afterEach, beforeEach, mock, test } from "bun:test"
import { Window } from "happy-dom"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"

let pathname = "/account"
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
  usePathname: () => pathname,
  useRouter: () => ({ refresh: () => {} }),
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
const { OrderDraft } = await import("../src/app/catalog/draft")
const { default: Home } = await import("../src/app/page")
const { default: Layout } = await import("../src/app/layout")
const { default: Orders } = await import("../src/app/orders/page")
const { Pagination } = await import("../src/app/pagination")
const { OrderDetails } = await import("../src/app/orders/details")
const { PrideSite } = await import("../src/app/pride-site")
const { default: Products } = await import("../src/app/products/page")
const { default: ProductPage } = await import("../src/app/products/[handle]/page")
const { ProductDetails } = await import("../src/app/products/[handle]/product-details")
const { orderDraftKeys } = await import("../src/lib/order-draft-key")

const company = { company_name: "Мастерская", company_location: "Пенза" }
const profile = { company, email: "buyer@example.test", member_id: "pcm_buyer" }
const product = {
  id: "p1",
  handle: "губка",
  title: "Губка",
  description: "Для посуды",
  images: [{ url: "https://example.test/first.png", alt: null }, { url: "https://example.test/second.png", alt: "Второй ракурс" }],
  variants: [
    { id: "v1", title: "Синяя", sku: "BLUE", items_per_pack: 2, packs_per_box: 5, items_per_box: 10 },
    { id: "v2", title: "Белая", sku: "WHITE", items_per_pack: 3, packs_per_box: 40, items_per_box: 120 },
  ],
}
const productPath = "/portal/public-catalog?handle=%D0%B3%D1%83%D0%B1%D0%BA%D0%B0&limit=1"
const order = {
  id: "o1", order_number: 13892, created_at: "2026-12-02T09:00:00Z", status_label: "Заказ создан",
  effective_items: [{ variant_id: "a", product_title: "Губка", thumbnail: "https://example.test/a.jpg", quantity: 3 }, { variant_id: "b", product_title: "Мочалка", quantity: 10 }], effective_total_kopecks: 15000000, proposal: { status: "pending" },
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
    const cart = document.querySelector('.pride-nav a[href="/cart"]')
    if (link.getAttribute("href") === "/account") {
      assert.equal(cart?.querySelector("img").alt, "Корзина")
      assert.equal(cart.previousElementSibling.getAttribute("href"), "/chat")
    } else assert.equal(cart, null)
    assert.doesNotMatch(document.querySelector("header").textContent, /Мастерская|Менеджер|Администратор/)
    return [link.getAttribute("href"), link.textContent]
  }
  assert.deepEqual(await accountLink(), ["/login", "Личный кабинет"])
  assert.equal(requests.length, 0)

  cookies.set("pride_customer", "buyer")
  respond("/portal/me", profile)
  assert.deepEqual(await accountLink(), ["/account", "Личный кабинет"])
  assert.deepEqual(requests.at(-1), ["/portal/me", "Bearer buyer"])

  cookies.set("pride_user", "staff")
  respond("/admin/portal/me", { role: "manager" })
  assert.deepEqual(await accountLink(), ["/staff", "Личный кабинет"])
  assert.deepEqual(requests.at(-1), ["/admin/portal/me", "Bearer staff"])
  respond("/admin/portal/me", { role: "administrator" })
  assert.deepEqual(await accountLink(), ["/staff", "Личный кабинет"])
  respond("/admin/portal/me", {}, 403)
  assert.deepEqual(await accountLink(), ["/account", "Личный кабинет"])
  respond("/portal/me", {}, 503)
  assert.deepEqual(await accountLink(), ["/login", "Личный кабинет"])
  respond("/portal/me", {}, 400)
  await assert.rejects(() => renderSite(home), /Portal returned 400/)
})

test("buyer pages share the cabinet navigation and identify the current section", async () => {
  cookies.set("pride_customer", "buyer")
  respond("/portal/me?contact=1", profile)
  respond("/portal/orders?limit=5", { orders: [] })
  respond("/portal/orders?view=active&limit=30&offset=0", { orders: [], count: 0 })
  const layouts = [
    ["/account", await import("../src/app/account/layout"), await Account()],
    ["/orders", await import("../src/app/orders/layout"), await Orders({ searchParams: Promise.resolve({}) })],
    ["/cart", await import("../src/app/cart/layout")],
    ["/chat", await import("../src/app/chat/layout")],
    ["/documents", await import("../src/app/documents/layout")],
    ["/orders/por_a", await import("../src/app/orders/layout")],
    ["/account/password", await import("../src/app/account/layout")],
    ["/account/notifications", await import("../src/app/account/layout")],
  ]
  for (const [path, layout, content] of layouts) {
    pathname = path
    const active = path === "/orders/por_a" ? "/orders" : path === "/account/password" ? "/account" : path
    document.body.innerHTML = renderToStaticMarkup(createElement(layout.default, null, content))
    const menu = document.querySelector('nav[aria-label="Разделы кабинета компании"]')
    assert.ok(menu, active)
    assert.deepEqual([...menu.querySelectorAll('a[aria-current="page"]')].map(a => a.getAttribute("href")), [active])
    for (const href of ["/account", "/orders", "/cart", "/chat", "/documents", "/account/notifications", "/products"]) {
      assert.ok(document.querySelector(`a[href="${href}"]`), href)
    }
    assert.equal(menu.querySelectorAll("a").length, 6)
    assert.equal(document.querySelectorAll('a[href="/account/password"]').length, path === "/account" ? 1 : 0)
    assert.match(document.querySelector("header").textContent, /Выход/)
    assert.match(document.querySelector("footer").textContent, /Все права защищены/)
  }
})

test("the account and order history show the buyer's orders and keep profile navigation on temporary failure", async () => {
  await assert.rejects(Account, /redirect \/login/)
  cookies.set("pride_customer", "buyer")
  respond("/portal/me?contact=1", profile)
  respond("/portal/orders?limit=5", { orders: [order] })
  const account = renderToStaticMarkup(await Account())
  assert.match(account, /buyer@example\.test/)
  assert.match(account, /href="\/orders\/o1".*Ожидает решения по предложению/)
  assert.match(account, /href="\/orders"/)

  respond("/portal/orders?view=active&limit=30&offset=0", { orders: [{ ...order, proposal: null }], count: 1 })
  const history = renderToStaticMarkup(await Orders({ searchParams: Promise.resolve({}) }))
  assert.match(history, /href="\/orders\/o1"/)
  assert.doesNotMatch(history, /Ожидает решения/)
  assert.match(renderToStaticMarkup(await Layout({ children: "Кабинет" })), /href="\/account"/)

  respond("/portal/orders?limit=5", { orders: [] })
  assert.match(renderToStaticMarkup(await Account()), /У компании пока нет заявок/)
  responses.set("/portal/orders?limit=5", new TypeError("fetch failed"))
  assert.match(renderToStaticMarkup(await Account()), /buyer@example\.test.*Последние заявки временно недоступны/)
  respond("/portal/orders?limit=5", {}, 400)
  await assert.rejects(Account, /Portal returned 400/)
  respond("/portal/orders?limit=5", { orders: [] })
  respond("/portal/me?contact=1", {}, 401)
  await assert.rejects(Account, /redirect \/login/)
})

test("buyer contact is personal, and company details come from the approved company", async () => {
  cookies.set("pride_customer", "buyer")
  respond("/portal/orders?limit=5", { orders: [] })
  const shared = { ...company, inn: "1234567890", full_name: "Другой закупщик", phone: "1111111" }
  const contact = { full_name: "Тестовый покупатель", phone: "7654321", position: "Закупщик" }
  respond("/portal/me?contact=1", { ...profile, company: shared, contact })
  const html = renderToStaticMarkup(await Account())
  for (const value of [...Object.values(contact), profile.email, shared.inn, shared.company_location]) assert.ok(html.includes(value))
  assert.doesNotMatch(html, /Другой закупщик|1111111/)
  respond("/portal/me?contact=1", { ...profile, company: shared })
  const older = renderToStaticMarkup(await Account())
  assert.match(older, /Не указано/)
  assert.doesNotMatch(older, /Другой закупщик|1111111/)
})

const openLegacyCatalog = async (page = "1") => Catalog({ searchParams: Promise.resolve({ page }) })
const privateProduct = {
  id: product.id, handle: product.handle, title: product.title, description: product.description, thumbnail: null,
  variants: [{ id: "v1", title: "Синяя", sku: "BLUE", unit_amount_kopecks: 45000 }],
}
const legacyFirst = "/portal/catalog?limit=30&offset=0"
const legacySecond = "/portal/catalog?limit=30&offset=30"
const publicFirst = "/portal/public-catalog?limit=100&offset=0"
const publicSecond = "/portal/public-catalog?limit=100&offset=100"

function legacyPage(path, products, count) {
  respond(path, { products, count, currency_code: "rub", limit: 30, offset: path === legacyFirst ? 0 : 30 })
}

test("the old catalog redirects guests without comparing the catalogs", async () => {
  await assert.rejects(() => openLegacyCatalog("2"), /redirect \/products/)
  assert.equal(requests.length, 0)
})

test("the old catalog redirects buyers when later public pages cover all orderable variants", async () => {
  cookies.set("pride_customer", "buyer")
  legacyPage(legacyFirst, [privateProduct], 31)
  legacyPage(legacySecond, [{ ...privateProduct, id: "p2", variants: [
    { id: "not-orderable", title: "Без цены", sku: null, unit_amount_kopecks: null },
    { id: "v2", title: "Белая", sku: "WHITE", unit_amount_kopecks: 0 },
  ] }], 31)
  respond(publicFirst, { products: [], next_offset: 100 })
  respond(publicSecond, { products: [
    { ...product, variants: [product.variants[0]] },
    { ...product, id: "p2", handle: "white", variants: [product.variants[1]] },
  ], next_offset: null })
  await assert.rejects(() => openLegacyCatalog(), /redirect \/products/)
  assert.deepEqual(requests.map(([path]) => path).sort(), [legacyFirst, legacySecond, publicFirst, publicSecond].sort())
  assert.ok(requests.filter(([path]) => path.startsWith("/portal/public-catalog")).every(([, token]) => token === undefined))
  assert.ok(globalThis.fetch.mock.calls.every(([, options]) => options.method === "GET"))
})

test("the old catalog keeps a later orderable variant with no exact public ID available in the current draft", async () => {
  cookies.set("pride_customer", "buyer")
  legacyPage(legacyFirst, [privateProduct], 31)
  legacyPage(legacySecond, [{ ...privateProduct, variants: [
    { ...privateProduct.variants[0], id: "v1-legacy", title: "Синяя (другая фасовка)", unit_amount_kopecks: 0 },
    { id: "not-orderable", title: "Без цены", sku: null, unit_amount_kopecks: null },
  ] }], 31)
  respond(publicFirst, { products: [product], next_offset: null })
  respond("/portal/me", profile)
  const fallback = await openLegacyCatalog("2")
  const html = renderToStaticMarkup(fallback)
  assert.match(html, /Синяя \(другая фасовка\)/)
  assert.match(html, /Недоступно для заказа/)
  assert.match(html, /href="\/products"/)
  assert.match(html, /href="\/catalog\?page=1"/)
  assert.match(html, /Заявка на заказ/)
  assert.equal(requests.filter(([path]) => path === legacySecond).length, 1)

  respond("/portal/cart", { cart: { revision: "initial", items: [{
    variant_id: "v1-legacy", product_title: "Губка", variant_title: "Синяя (другая фасовка)",
    unit_amount_kopecks: 0, quantity: 2,
  }] } })
  root = createRoot(document.body)
  await act(() => root.render(fallback))
  const addButtons = [...document.querySelectorAll('button[aria-label^="Добавить:"]')]
  assert.deepEqual(addButtons.map(button => button.getAttribute("aria-label")), ["Добавить: Губка · Синяя (другая фасовка)"])
  assert.equal(addButtons[0].disabled, false)
  assert.match(addButtons[0].textContent, /В заявке 2/)
  assert.ok(requests.some(([path, token]) => path === "/portal/cart" && token === "Bearer buyer"))
})

test("a rejected buyer session cannot open the old catalog", async () => {
  cookies.set("pride_customer", "expired")
  respond(legacyFirst, {}, 403)
  await assert.rejects(() => openLegacyCatalog(), /redirect \/products/)
  assert.deepEqual(requests, [[legacyFirst, "Bearer expired"]])
})

test("pagination changes only the page query parameter", () => {
  document.body.innerHTML = renderToStaticMarkup(createElement(Pagination, {
    path: "/cart?tab=history&page=2", count: 100, offset: 30, label: "Страницы заявок",
  }))
  const links = [...document.querySelectorAll("nav a")]
  assert.deepEqual(links.map(link => link.getAttribute("href")), ["/cart?tab=history&page=1", "/cart?tab=history&page=3"])
})

test("the cart verifies membership before displaying a draft or redirecting old history links", async () => {
  const { default: Cart } = await import("../src/app/cart/page")
  const open = async search => renderToStaticMarkup(await Cart({ searchParams: Promise.resolve(search) }))
  await assert.rejects(() => open({}), /redirect \/login/)
  assert.equal(requests.length, 0)
  cookies.set("pride_customer", "buyer")
  respond("/portal/me", {}, 403)
  await assert.rejects(() => open({ tab: "history" }), /redirect \/login/)
  respond("/portal/me", {}, 500)
  await assert.rejects(() => open({}), /Portal returned 500/)
  respond("/portal/me", profile)
  document.body.innerHTML = await open({ tab: ["history", "history"] })
  assert.equal(document.querySelector("h1").textContent, "Корзина")
  assert.deepEqual(requests.map(([path]) => path), ["/portal/me", "/portal/me", "/portal/me"])
})

test("the buyer favorites tab lists only saved products and offers explicit variants", async () => {
  const { default: Cart } = await import("../src/app/cart/page")
  cookies.set("pride_customer", "buyer")
  respond("/portal/me", profile)
  respond("/portal/catalog?favorites=1&limit=30&offset=0", { count: 1, products: [{
    id: "prod_a", title: "Губка", thumbnail: "https://example.test/photo.png", handle: "blue",
    variants: ["Синяя", "Красная"].map((title, i) => ({ id: `v${i}`, title, unit_amount_kopecks: 7000 })),
  }] })
  const content = await Cart({ searchParams: Promise.resolve({ tab: "favorites" }) })
  document.body.innerHTML = renderToStaticMarkup(content)
  assert.equal(document.querySelector('[aria-current="page"]').textContent, "Избранное")
  assert.equal(document.querySelector("h1").textContent, "Корзина")
  assert.equal(document.querySelector("#order-draft"), null)
  assert.match(document.body.textContent, /Синяя/)
  assert.match(document.body.textContent, /Красная/)
  assert.equal(document.querySelectorAll('button[aria-label^="Добавить в корзину:"]').length, 2)
  assert.ok(requests.some(([path, token]) => path.includes("favorites=1") && token === "Bearer buyer"))
})

test("old history links redirect to the same orders page and never trust raw query values", async () => {
  const { default: Cart } = await import("../src/app/cart/page")
  cookies.set("pride_customer", "buyer")
  respond("/portal/me", profile)
  const history = page => Cart({ searchParams: Promise.resolve({ tab: "history", page }) })
  await assert.rejects(() => history("2"), /redirect \/orders\?page=2$/)
  await assert.rejects(() => history("not-a-number"), /redirect \/orders$/)
  await assert.rejects(() => history(["2", "3"]), /redirect \/orders$/)
})

test("orders show the effective position count, total and links for each order without extra requests", async () => {
  const open = async page => renderToStaticMarkup(await Orders({ searchParams: Promise.resolve({ page }) }))
  cookies.set("pride_customer", "buyer")
  respond("/portal/orders?view=active&limit=30&offset=0", { orders: [], count: 0 })
  assert.match(await open(), /У компании пока нет заявок/)
  respond("/portal/orders?view=active&limit=30&offset=30", {
    orders: [{ ...order, status_label: "Заявка отправлена", proposal: null }], count: 70,
  })
  document.body.innerHTML = await open("2")
  assert.equal(document.querySelector('a[href="/orders/o1"]').textContent, "№0013892")
  assert.match(document.body.textContent, /Заявка отправлена/)
  assert.match(document.body.textContent, /Кол-во позиций: 3/)
  assert.match(document.body.textContent, /150\s000,00\s₽/)
  assert.ok(document.querySelector('a[href="/chat?order_id=o1"]'))
  assert.equal(document.querySelector('.order-products img').alt, "Губка")
  assert.match(document.body.textContent, /Мочалка/)
  assert.equal(document.querySelector('.order-products button'), null)
  assert.equal(document.querySelector('.order-tabs [aria-current]').textContent, 'Активные')
  const links = [...document.querySelectorAll('nav[aria-label="Страницы заявок"] a')]
  assert.deepEqual(links.map(link => link.getAttribute("href")), ["/orders?page=1", "/orders?page=3"])
  assert.equal(requests.length, 2)
  respond("/portal/orders?view=active&limit=30&offset=60", { orders: [], count: 1 })
  assert.match(await open("3"), /На этой странице заявок нет/)
  respond("/portal/orders?view=active&limit=30&offset=0", {}, 401)
  await assert.rejects(() => open(), /redirect \/login/)
})

test("favorites navigation clears the current category and considers products from the whole catalog", async () => {
  const category = { id: "household", name: "Хозяйственные", rank: 0 }
  respond("/portal/public-catalog?limit=100&offset=0", {
    products: [{ ...product, categories: [category] }, { ...product, id: "p2", handle: "cloth" }],
    next_offset: null,
  })
  const renderCatalog = async params => renderSite(await Products({ searchParams: Promise.resolve(params) }))
  const filters = () => document.querySelector('nav[aria-label="Фильтры каталога"]')
  document.body.innerHTML = await renderCatalog({ category: category.id })
  const favorites = filters().querySelector('a[href="/products?favorites=1"]')
  assert.equal(favorites?.textContent, "Избранное")
  assert.equal(favorites.hasAttribute("aria-current"), false)
  assert.ok(document.querySelector('[data-product-handle]'))
  assert.equal(document.querySelector('[data-product-handle="cloth"]'), null)

  document.body.innerHTML = await renderCatalog({ category: category.id, favorites: "1" })
  assert.equal(filters().querySelector('[aria-current="page"]').textContent, "Избранное")
  assert.equal(document.querySelector('.pride-product-breadcrumbs [aria-current="page"]'), null)
  const catalog = await Products({ searchParams: Promise.resolve({ category: category.id, favorites: "1" }) })
  localStorage.setItem("pride-guest-favorites", JSON.stringify(["p2"]))
  document.body.innerHTML = ""
  await renderFavorites(await catalog.type(catalog.props))
  assert.equal(document.querySelectorAll('[data-product-handle]').length, 1)
  assert.ok(document.querySelector('[data-product-handle="cloth"]'))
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
  assert.deepEqual(tabs.map(tab => tab.textContent), ["Хозяйственные", "Автомобильные", "Избранное"])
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

test("the product page keeps prices private and offers only approved catalog variants", async () => {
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
  assert.match(guest, /id="contacts".*Связаться с менеджером/)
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

  assert.match(orderDraftKeys("buyer", "token").legacyKey, /^pride-draft:[a-f0-9]{64}$/)
  assert.equal(orderDraftKeys("buyer", "old").storageKey, orderDraftKeys("buyer", "new").storageKey)
  assert.notEqual(orderDraftKeys("buyer", "token").storageKey, orderDraftKeys("other", "token").storageKey)
})

test("the gallery and variant selection show the current packaging, photo and box price", async () => {
  root = createRoot(document.body)
  const token = "buyer"
  cookies.set("pride_customer", token)
  respond("/portal/me", profile)
  respond("/portal/cart", { cart: { revision: "initial", items: [] } })
  const { storageKey } = orderDraftKeys(profile.member_id, token)
  const render = (details, prices) => act(() => root.render(createElement(OrderDraft, {
    storageKey, summaryAfterProducts: true,
  }, createElement(ProductDetails, { product: details, prices }))))
  await render(product, { v1: null, v2: 45000 })
  assert.match(document.body.textContent, /Недоступно для заказа/)
  const packaging = () => [...document.querySelectorAll(".pride-product-specs dl > div")]
    .slice(0, 2).map(row => [row.querySelector("dt").textContent, row.querySelector("dd").textContent])
  assert.deepEqual(packaging(), [["Губок в пачке:", "2"], ["Пачек в коробке:", "5"]])
  assert.equal(document.querySelector(".pride-product-detail-photo img").alt, "Губка")
  await act(() => document.querySelector('[aria-label="Второй ракурс"]').click())
  assert.equal(document.querySelector(".pride-product-detail-photo img").alt, "Второй ракурс")
  const select = document.querySelector("select")
  await act(() => {
    select.value = "1"
    select.dispatchEvent(new window.Event("change", { bubbles: true }))
  })
  assert.match(document.querySelector(".pride-product-specs").textContent, /WHITE/)
  assert.deepEqual(packaging(), [["Губок в пачке:", "3"], ["Пачек в коробке:", "40"]])
  assert.match(document.querySelector(".pride-product-price").textContent, /450.*за коробку/)
  assert.equal(document.querySelector("button.pride-product-order").getAttribute("aria-label"), "В корзину: Губка · Белая")

  await render({ ...product, variants: product.variants.slice(0, 1), images: product.images.slice(0, 1), description: null }, null)
  assert.equal(document.querySelector("select"), null)
  assert.equal(document.querySelector(".pride-product-detail-photo img").alt, "Губка")
  assert.equal(document.querySelector("a.pride-product-order").getAttribute("href"), "/apply")
})

test("order details show ordered and proposed boxes with their server prices", () => {
  const ordered = { variant_id: "v1", product_title: "Губка", variant_title: "Синяя", quantity: 2, unit_amount_kopecks: 45000 }
  const proposed = { ...ordered, variant_id: "v2", variant_title: "Белая", quantity: 1, unit_amount_kopecks: 62000 }
  document.body.innerHTML = renderToStaticMarkup(createElement(OrderDetails, {
    order: { ...order, effective_items: [ordered], effective_total_kopecks: 90000,
      proposal: { status: "pending", items: [proposed], total_kopecks: 62000 } },
    messages: [{ id: "m1", created_at: order.created_at, author_email: "staff@example.test", text: "Предложение отправлено" }],
  }))
  const lines = [...document.querySelectorAll("section ul li span:nth-child(2)")]
  assert.equal(lines.length, 2)
  assert.match(lines[0].textContent, /^Коробок: 2 · 450,00\s*₽ за коробку$/)
  assert.match(lines[1].textContent, /^Коробок: 1 · 620,00\s*₽ за коробку$/)
  assert.match(document.querySelector("section p").textContent, /Итого 900/)
})

test("color swatches open the first photo specific to the color and select its variant", async () => {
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
  const token = "buyer"
  cookies.set("pride_customer", token)
  respond("/portal/me", profile)
  respond("/portal/cart", { cart: { revision: "initial", items: [] } })
  const { storageKey } = orderDraftKeys(profile.member_id, token)
  await act(() => root.render(createElement(OrderDraft, { storageKey },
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
  assert.equal(document.querySelector("button.pride-product-order").getAttribute("aria-label"), "В корзину: Губка · Белая")

  await click("Красный")
  expectPhoto(common.url)
  await click("Второй ракурс")
  expectPhoto(product.images[1].url)
  await click("Синий")
  expectPhoto(blue.url)
  await click("Фото 1")
  expectPhoto(common.url)
})

const favoritesKey = "pride-guest-favorites"

async function favoritesCatalog(onlyFavorites = false) {
  const { FavoritesCatalog } = await import("../src/app/products/favorites-catalog")
  return createElement(FavoritesCatalog, {
    onlyFavorites,
    cards: [product, { ...product, id: "p2", title: "Салфетка", handle: "cloth" }].map(item => ({
      id: item.id, title: item.title, handle: item.handle,
      view: createElement("a", { href: `/products/${item.handle}` }, item.title),
    })),
  })
}

async function renderFavorites(children) {
  const { default: CurrentLayout } = await import("../src/app/layout")
  const layout = await CurrentLayout({ children })
  const main = layout.props.children.props.children.find(child => child.type === "main")
  root ??= createRoot(document.body)
  await act(() => root.render(main.props.children))
}

const heart = (id = product.handle) => document.querySelector(`[data-product-handle="${id}"] .pride-product-favorite`)
const filterFavorites = () => document.querySelector('a[href="/products?favorites=1"]')

test("guests mark whole products without navigating, filter them, and keep the list after reopening", async () => {
  const catalog = await favoritesCatalog()
  await renderFavorites(catalog)
  assert.equal(heart().closest("a"), null)
  assert.match(heart().getAttribute("aria-label"), /Губка/)
  assert.equal(heart().getAttribute("aria-pressed"), "false")
  await act(() => heart().click())
  assert.equal(heart().getAttribute("aria-pressed"), "true")
  assert.deepEqual(JSON.parse(localStorage.getItem(favoritesKey)), ["p1"])
  await renderFavorites(await favoritesCatalog(true))
  assert.equal(filterFavorites().getAttribute("aria-current"), "page")
  assert.equal(heart("cloth"), null)
  await act(() => root.render(null))
  await renderFavorites(catalog)
  assert.equal(heart().getAttribute("aria-pressed"), "true")
  await renderFavorites(await favoritesCatalog(true))
  await act(() => heart().click())
  assert.equal(heart(), null)
  assert.match(document.body.textContent, /Нет товаров в избранном/)
  assert.equal(localStorage.getItem(favoritesKey), null)
})

test("the layout imports after sign-in, retries failures, and signs out without exposing account favorites", async () => {
  const catalog = await favoritesCatalog()
  const bodies = []
  const token = "buyer"
  const expected = ["p2", "p1"]
  localStorage.setItem(favoritesKey, JSON.stringify(["p1", "p1", null, "invalid id"]))
  await renderFavorites("Гостевая домашняя страница")
  assert.equal(requests.length, 0)

  let apiStatus = 503
  globalThis.fetch = mock(async (target, options) => {
    assert.equal(new URL(target).pathname, "/portal/favorites")
    assert.equal(options.headers.Authorization, `Bearer ${token}`)
    bodies.push(options.body ? JSON.parse(options.body) : null)
    return Response.json({ product_ids: expected }, { status: apiStatus })
  })
  cookies.set("pride_customer", token)
  await renderFavorites("Кабинет")
  assert.deepEqual(bodies, [{ operation: "merge", product_ids: ["p1"] }])
  assert.notEqual(localStorage.getItem(favoritesKey), null)
  await renderFavorites(catalog)
  assert.equal(heart().disabled, true)
  assert.match(document.querySelector('[role="status"]').textContent, /Не удалось/)

  apiStatus = 200
  const retry = [...document.querySelectorAll("button")].find(button => button.textContent === "Повторить")
  await act(() => retry.click())
  assert.deepEqual(bodies[1], bodies[0])
  assert.equal(localStorage.getItem(favoritesKey), null)
  assert.equal(heart().getAttribute("aria-pressed"), "true")
  assert.equal(heart("cloth").getAttribute("aria-pressed"), "true")

  await act(() => heart().click())
  assert.deepEqual(bodies[2], { operation: "set", product_id: "p1", favorite: false })
  assert.equal(localStorage.getItem(favoritesKey), null)
  cookies.delete("pride_customer")
  await renderFavorites(catalog)
  assert.equal(heart().getAttribute("aria-pressed"), "false")
  assert.equal(heart("cloth").getAttribute("aria-pressed"), "false")
})

test("favorites retry preserves unconfirmed guest marks and reconciles another tab on focus", async () => {
  const catalog = await favoritesCatalog()
  await renderFavorites(catalog)
  localStorage.setItem(favoritesKey, '["p1"]')
  await act(() => window.dispatchEvent(new window.StorageEvent("storage", { key: favoritesKey })))
  assert.equal(heart().getAttribute("aria-pressed"), "true")

  const snapshots = []
  globalThis.fetch = mock(async (_target, options) => {
    const body = JSON.parse(options.body)
    snapshots.push(body.product_ids)
    if (snapshots.length === 1) return Response.json({ product_ids: [] })
    if (snapshots.length === 2) localStorage.setItem(favoritesKey, '["p1","p2"]')
    return Response.json({ product_ids: body.product_ids })
  })
  cookies.set("pride_customer", "buyer")
  await renderFavorites(catalog)
  assert.equal(localStorage.getItem(favoritesKey), '["p1"]')
  assert.equal(heart().disabled, true)
  await act(() => window.dispatchEvent(new window.Event("focus")))
  assert.equal(localStorage.getItem(favoritesKey), '["p2"]')
  assert.equal(heart().getAttribute("aria-pressed"), "true")
  assert.equal(heart("cloth").getAttribute("aria-pressed"), "false")
  assert.deepEqual(snapshots, [["p1"], ["p1"]])
})

test("a stale signed-in tab cannot write favorites to a different customer session", async () => {
  const catalog = await favoritesCatalog()
  cookies.set("pride_customer", "original-buyer")
  respond("/portal/favorites", { product_ids: ["p1"] })
  await renderFavorites(catalog)
  assert.equal(heart().getAttribute("aria-pressed"), "true")
  assert.deepEqual(requests, [["/portal/favorites", "Bearer original-buyer"]])
  cookies.set("pride_customer", "another-buyer")
  await act(() => heart().click())
  assert.equal(requests.length, 1)
  assert.equal(localStorage.getItem(favoritesKey), null)
  assert.equal(heart().getAttribute("aria-pressed"), "false")
  assert.match(document.querySelector('[role="status"]').textContent, /Не удалось/)
})


test("archive preserves its page and offers details without a chat button", async () => {
  cookies.set("pride_customer", "buyer")
  const open = page => Orders({ searchParams: Promise.resolve({ tab: "archive", page }) })
  respond("/portal/orders?view=archive&limit=30&offset=0", { orders: [], count: 0 })
  assert.match(renderToStaticMarkup(await open()), /Архив пока пуст/)
  respond("/portal/orders?view=archive&limit=30&offset=30", { orders: [{ ...order, received_at: order.created_at, proposal: null }], count: 70 })
  document.body.innerHTML = renderToStaticMarkup(await open("2"))
  assert.equal(document.querySelector('.order-tabs [aria-current]').textContent, 'Архив')
  assert.match(document.body.textContent, /Получен/)
  assert.equal(document.querySelector('.order-chat'), null)
  assert.ok(document.querySelector('a[href="/orders/o1"]'))
  assert.ok(document.querySelector('a[href="/orders?tab=archive&page=3"]'))
})

test("arrows move the photo and quantity together in just one order", async () => {
  const { OrderList } = await import("../src/app/orders/order-list")
  const third = { variant_id: "c", quantity: 42, product_title: "Щётка", thumbnail: "https://example.test/c.jpg" }
  const row = { ...order, effective_items: [...order.effective_items, third] }
  root = createRoot(document.body)
  await act(() => root.render(createElement(OrderList, { orders: [row, { ...row, id: "o2", order_number: 2 }] })))
  const [first, second] = document.querySelectorAll(".order-products")
  const next = '[aria-label="Следующий товар"]'
  const prev = '[aria-label="Предыдущий товар"]'
  assert.equal(first.querySelector(prev), null)
  await act(() => first.querySelector(next).click())
  assert.equal(first.querySelector(next), null)
  assert.equal(first.querySelector("img").alt, "Щётка")
  assert.match(first.textContent, /Кол-во позиций: 42/)
  assert.equal(second.querySelector("img").alt, "Губка")
  await act(() => first.querySelector(prev).click())
  assert.equal(first.querySelector("img").alt, "Губка")
})
