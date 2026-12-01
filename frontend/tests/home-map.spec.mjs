import { expect, test } from "@playwright/test"
import { browserBaseURL } from "./browser-helpers.mjs"

const tile = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDsQAAAAASUVORK5CYII=", "base64")

test("the homepage map loads OpenStreetMap tiles and can be zoomed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route("https://tile.openstreetmap.org/**", route => route.fulfill({ contentType: "image/png", body: tile }))

  await page.goto(browserBaseURL)
  const map = page.getByRole("region", { name: "Карта проезда" })
  const firstTile = page.waitForRequest("https://tile.openstreetmap.org/17/**")
  await map.scrollIntoViewIfNeeded({ timeout: 5000 })
  expect((await (await firstTile).allHeaders()).referer).toBe(`${browserBaseURL}/`)
  expect((await map.getByRole("group").boundingBox()).width).toBe((await map.boundingBox()).width)

  await expect(map.getByRole("link", { name: "OpenStreetMap" })).toBeVisible()
  await expect(map.getByRole("link", { name: "Построить маршрут" })).toBeVisible()
  await expect(map.getByText("улица Гагарина, 11", { exact: true })).toBeVisible()
  await map.getByRole("button", { name: "Офис Прайд" }).click()
  await expect(map.locator(".leaflet-popup")).toHaveText(/Пенза, улица Гагарина, 11/)
  const closerTile = page.waitForRequest("https://tile.openstreetmap.org/18/**")
  await map.getByRole("button", { name: "Увеличить масштаб" }).click()
  await closerTile
  await expect(page.locator("iframe[src*='map-widget']")).toHaveCount(0)
})

test("the route stays available when map tiles cannot load", async ({ page }) => {
  await page.route("https://tile.openstreetmap.org/**", route => route.abort())
  await page.goto(browserBaseURL)
  const map = page.getByRole("region", { name: "Карта проезда" })
  await map.scrollIntoViewIfNeeded()
  await expect(map.getByRole("status")).toHaveText("Карта временно недоступна.")
  await expect(map.getByRole("link", { name: "Построить маршрут" })).toBeVisible()
})
