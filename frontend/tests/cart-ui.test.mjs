import assert from "node:assert/strict"
import { afterEach, mock, test } from "bun:test"
import { Window } from "happy-dom"
import { act, createElement as html } from "react"
import { createRoot } from "react-dom/client"

const window = new Window({ url: "https://example.test/" })
for (const [key, value] of Object.entries({ window, document: window.document,
  localStorage: window.localStorage, sessionStorage: window.sessionStorage, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, key, { configurable: true, value })
}
const line = { variant_id: "blue", product_title: "Губка", variant_title: "Синяя", unit_amount_kopecks: 15000000, quantity: 1 }
const empty = { revision: "a", items: [] }
const full = { revision: "b", items: [{ ...line, available: true }] }
const cartAction = mock()
mock.module("../src/app/cart/actions", () => ({ cartAction }))
mock.module("next/link", () => ({ default: ({ children, ...props }) => html("a", props, children) }))
mock.module("../src/app/forms", () => ({ Feedback: ({ error }) => error ? html("p", { role: "alert" }, error) : null }))
const { AddLine, OrderDraft } = await import("../src/app/catalog/draft")
let root
async function mount(summaryAfterProducts = false) {
  root = createRoot(document.body)
  await act(() => root.render(html(OrderDraft, { storageKey: "buyer", legacyKey: "token", summaryAfterProducts }, html(AddLine, { line }))))
}
const button = text => [...document.querySelectorAll("button")].find(node => node.textContent.includes(text))
const click = text => act(() => button(text).click())
afterEach(async () => {
  await act(() => root.unmount())
  localStorage.clear()
  sessionStorage.clear()
  cartAction.mockReset()
})

test("the reused product widget sends only IDs and box quantities and opens the full cart", async () => {
  cartAction.mockResolvedValueOnce({ cart: empty }).mockResolvedValueOnce({ cart: full })
    .mockResolvedValueOnce({ cart: empty, order_id: "por_title" })
  await mount(true)
  await click("Добавить")
  assert.deepEqual(cartAction.mock.calls[1], ["buyer", { action: "edit", revision: "a", items: [{ variant_id: "blue", quantity: 1 }] }])
  assert.equal(document.querySelector('a[href="/cart"]').textContent, "Открыть корзину")
  assert.match(document.body.textContent, /Коробок/)
  await act(() => document.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })))
  assert.deepEqual(cartAction.mock.calls[2], ["buyer", { action: "submit", revision: "b" }])
  assert.ok(document.querySelector('a[href="/orders/por_title"]'))
})

test("the cart imports a legacy snapshot without sending prices and keeps it after a failed transfer", async () => {
  localStorage.setItem("buyer", JSON.stringify({ id: "old", items: [line] }))
  cartAction.mockResolvedValueOnce({ error: "Ошибка" }).mockResolvedValueOnce({ cart: full })
    .mockResolvedValueOnce({ cart: empty })
  await mount()
  assert.deepEqual(cartAction.mock.calls[0], ["buyer", { action: "import", draft_id: "old", items: [{ variant_id: "blue", quantity: 1 }] }])
  assert.ok(localStorage.getItem("buyer"))
  assert.match(document.body.textContent, /Ошибка/)
  await click("Убрать")
  assert.match(document.body.textContent, /Добавьте нужные варианты/)
})


test("a nonempty account cart does not erase the skipped browser draft", async () => {
  const saved = JSON.stringify({ id: "old", items: [line] })
  sessionStorage.setItem("token", saved)
  cartAction.mockResolvedValueOnce({ cart: full, import_processed: false })
  await mount()
  assert.equal(sessionStorage.getItem("token"), saved)
  assert.match(document.body.textContent, /Губка/)
  cartAction.mockResolvedValueOnce({ cart: empty, import_processed: true })
  await act(async () => { window.dispatchEvent(new window.Event("focus")); await Promise.resolve() })
  assert.equal(sessionStorage.getItem("token"), null)
})
