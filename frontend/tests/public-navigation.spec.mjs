import { expect, test } from "@playwright/test"
import { browserBaseURL } from "./browser-helpers.mjs"

test.use({ reducedMotion: "no-preference" })

test("the catalog logo restores the exact home scroll position as the catalog slides down", async ({ page }) => {
  await page.goto(browserBaseURL)
  const firstCategory = page.locator("a.pride-category").first()
  await firstCategory.scrollIntoViewIfNeeded()
  const homeScroll = await page.evaluate(() => window.scrollY)
  expect(homeScroll).toBeGreaterThan(0)

  await firstCategory.click()
  await expect(page).toHaveURL(browserBaseURL + "/products")
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await page.waitForFunction(() => !document.documentElement.matches(":active-view-transition"))
  await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight))
  const catalogScroll = await page.evaluate(() => window.scrollY)
  expect(catalogScroll).toBeGreaterThan(0)
  await expect(page.locator(".pride-nav-logo")).toBeInViewport()

  await page.evaluate(() => {
    window.scrollAtCatalogExit = null
    window.catalogClip = null
    document.addEventListener("animationstart", event => {
      if (event.animationName === "pride-catalog-slide" && event.pseudoElement.startsWith("::view-transition-old(")) {
        window.scrollAtCatalogExit = window.scrollY
        const { clipPath } = getComputedStyle(document.documentElement, event.pseudoElement)
        window.catalogClip = Number(clipPath.match(/^inset\(([\d.]+)px/)?.[1])
      }
    })
  })
  await page.locator(".pride-nav-logo").click()
  await expect(page).toHaveURL(browserBaseURL + "/")
  await expect.poll(() => page.evaluate(() => window.scrollAtCatalogExit)).toBe(homeScroll)
  expect(await page.evaluate(() => window.catalogClip)).toBe(catalogScroll)
  await page.waitForFunction(() => !document.documentElement.matches(":active-view-transition"))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(homeScroll)
})

test("the catalog logo opens the top of home when the catalog was opened directly", async ({ page }) => {
  await page.goto(browserBaseURL + "/products")
  await page.evaluate(() => window.scrollTo(0, 300))
  const logo = page.locator(".pride-nav-logo")
  await logo.click()
  await expect(page).toHaveURL(browserBaseURL + "/")
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})
