import assert from "node:assert/strict"
import { afterAll, afterEach, beforeAll, beforeEach, mock, test } from "bun:test"
import { Window } from "happy-dom"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"

const window = new Window()
const globals = {
  window,
  document: window.document,
  IS_REACT_ACT_ENVIRONMENT: true,
  IntersectionObserver: class {
    constructor(callback) { notifyVisibility = callback }
    observe = observe
    disconnect = disconnect
  },
}
const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
const observe = mock()
const disconnect = mock()
const tileEvents = new Map()
const tiles = {
  on: (event, callback) => tileEvents.set(event, callback),
  addTo: mock(),
}
const map = {
  setView: mock(() => map),
  remove: mock(),
  attributionControl: { setPrefix: mock() },
}
const createMap = mock(() => map)
const tileLayer = mock(() => tiles)
const zoom = mock(() => ({ addTo: mock() }))
const marker = mock(() => ({ addTo: () => ({ bindTooltip }) }))
const bindPopup = mock()
const bindTooltip = mock(() => ({ bindPopup }))

mock.module("leaflet", () => ({
  map: createMap,
  tileLayer,
  marker,
  control: { zoom },
  divIcon: options => options,
}))
const { HomeMap } = await import("../src/app/home-map")

let root
let notifyVisibility

beforeAll(() => {
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
})

beforeEach(async () => {
  mock.clearAllMocks()
  tileEvents.clear()
  root = createRoot(document.body)
  await act(() => root.render(createElement(HomeMap)))
})

afterEach(async () => {
  if (root) await act(() => root.unmount())
})

afterAll(async () => {
  await window.happyDOM.close()
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
})

async function showMap() {
  await act(async () => { notifyVisibility([{ isIntersecting: true }]) })
}

test("waits for visibility and mounts an attributed map with the office marker", async () => {
  const canvas = document.querySelector("[role=group]")
  assert.deepEqual(observe.mock.calls, [[canvas]])
  await act(() => notifyVisibility([{ isIntersecting: false }]))
  assert.equal(createMap.mock.calls.length, 0)
  assert.equal(disconnect.mock.calls.length, 0)

  await showMap()
  assert.equal(disconnect.mock.calls.length, 1)
  assert.equal(createMap.mock.calls[0][0], canvas)
  const [office, zoomLevel] = map.setView.mock.calls[0]
  assert.equal(zoomLevel, 17)
  assert.equal(marker.mock.calls[0][0], office)
  assert.match(bindPopup.mock.calls[0][0], /Гагарина, 11, литера Э/)
  assert.equal(bindTooltip.mock.calls[0][1].permanent, true)
  const [url, options] = tileLayer.mock.calls[0]
  assert.equal(url, "https://tile.openstreetmap.org/{z}/{x}/{y}.png")
  assert.match(options.attribution, /OpenStreetMap/)
  assert.equal(options.referrerPolicy, "strict-origin-when-cross-origin")
  assert.equal(zoom.mock.calls.length, 1)

  await act(() => root.unmount())
  root = null
  assert.equal(map.remove.mock.calls.length, 1)
})

test("shows a fallback after all tiles fail and clears it when a tile loads", async () => {
  await showMap()
  await act(() => tileEvents.get("load")())
  assert.equal(document.querySelector("[role=status]").textContent, "Карта временно недоступна.")
  const route = document.querySelector("[aria-label='Карта проезда'] a")
  assert.equal(route.textContent, "Построить маршрут")
  assert.match(new URL(route.href).searchParams.get("rtext"), /Гагарина, 11, литера Э/)

  await act(() => {
    tileEvents.get("tileload")()
    tileEvents.get("load")()
  })
  assert.equal(document.querySelector("[role=status]"), null)
})

test("keeps the route visible when Leaflet fails to initialize", async () => {
  createMap.mockImplementationOnce(() => { throw new Error("map initialization failed") })
  await showMap()
  assert.equal(document.querySelector("[role=status]").textContent, "Карта временно недоступна.")
  assert.equal(document.querySelector("[aria-label='Карта проезда'] a").textContent, "Построить маршрут")
})

test("does not mount Leaflet after unmounting during the import", async () => {
  await act(async () => {
    notifyVisibility([{ isIntersecting: true }])
    root.unmount()
    root = null
  })
  assert.equal(createMap.mock.calls.length, 0)
})
