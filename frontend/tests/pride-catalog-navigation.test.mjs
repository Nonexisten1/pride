import assert from "node:assert/strict"
import { afterAll, afterEach, beforeAll, beforeEach, mock, test } from "bun:test"
import { Window } from "happy-dom"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"

const window = new Window()
const { document } = window
const globals = { window, document, IS_REACT_ACT_ENVIRONMENT: true }
const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
const scrollTo = mock()

mock.module("next/link", () => ({
  default: ({ href, scroll, transitionTypes, onNavigate, children }) => createElement("a", {
    href,
    "data-scroll": String(scroll),
    "data-transition": transitionTypes.join(" "),
    onClick: event => {
      event.preventDefault()
      onNavigate()
    },
  }, children),
}))

const { PrideCatalogLink, RestoreHomeScroll } = await import("../src/app/pride-catalog-navigation")
const { ProductLink, RestoreProductCatalogScroll } = await import("../src/app/products/product-navigation")
let root

beforeAll(() => {
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
  window.scrollTo = scrollTo
})

beforeEach(() => {
  scrollTo.mockClear()
  document.documentElement.style.removeProperty("--pride-catalog-scroll")
  root = createRoot(document.body)
})

afterEach(async () => {
  await act(() => root.unmount())
})

afterAll(async () => {
  await window.happyDOM.close()
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
})

async function clickLink(href, scrollY, expectedScroll, expectedTransition, Link = PrideCatalogLink) {
  Object.defineProperty(window, "scrollY", { configurable: true, value: scrollY })
  await act(() => root.render(createElement(Link, { href }, "Navigate")))
  const link = document.querySelector("a")
  assert.equal(link.getAttribute("href"), href)
  assert.equal(link.dataset.scroll, String(expectedScroll))
  assert.equal(link.dataset.transition, expectedTransition)
  await act(() => link.click())
}

test("restores the saved home position once and clips the departing catalog at its current scroll", async () => {
  await act(() => root.render(createElement(RestoreHomeScroll)))
  assert.equal(scrollTo.mock.calls.length, 0)

  await clickLink("/products", 640, true, "pride-catalog-open")
  await clickLink("/", 1350, false, "pride-catalog-close")
  assert.equal(document.documentElement.style.getPropertyValue("--pride-catalog-scroll"), "1350px")

  await act(() => root.render(createElement(RestoreHomeScroll)))
  await act(() => root.render(null))
  await act(() => root.render(createElement(RestoreHomeScroll)))
  assert.deepEqual(scrollTo.mock.calls, [[{ top: 640, behavior: "instant" }]])
})

test("returns to the top of home after a direct catalog visit", async () => {
  await clickLink("/", 280, false, "pride-catalog-close")
  await act(() => root.render(createElement(RestoreHomeScroll)))
  assert.deepEqual(scrollTo.mock.calls, [[{ top: 0, behavior: "instant" }]])
})

test("opening a product and returning restores the catalog position once", async () => {
  await act(() => root.render(createElement(RestoreProductCatalogScroll)))
  assert.equal(scrollTo.mock.calls.length, 0)
  await clickLink("/products/sponge", 640, true, "pride-product-open", ProductLink)
  await clickLink("/products", 120, false, "pride-product-close", ProductLink)
  await act(() => root.render(createElement(RestoreProductCatalogScroll)))
  await act(() => root.render(null))
  await act(() => root.render(createElement(RestoreProductCatalogScroll)))
  assert.deepEqual(scrollTo.mock.calls, [[{ top: 640, behavior: "instant" }]])
})
