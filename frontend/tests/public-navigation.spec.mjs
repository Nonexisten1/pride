import { expect, test } from "@playwright/test"
import { browserBaseURL } from "./browser-helpers.mjs"

test.use({ reducedMotion: "no-preference" })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = options => {
      const storefrontTransition = options.types?.some(type => type.startsWith("pride-"))
      return start(storefrontTransition ? { ...options, types: [] } : options)
    }
  })
})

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
  await expect(page.locator("html")).not.toHaveAttribute("data-pride-catalog-motion")
})

test("the catalog logo opens the top of home when the catalog was opened directly", async ({ page }) => {
  await page.goto(browserBaseURL + "/products")
  await page.evaluate(() => window.scrollTo(0, 300))
  const logo = page.locator(".pride-nav-logo")
  await logo.click()
  await expect(page).toHaveURL(browserBaseURL + "/")
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})

test("the product panel slides and restores catalog scroll even without navigation transition types", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 640 })
  await page.goto(browserBaseURL + "/products")
  const products = page.locator("a.pride-product-link")
  test.skip(await products.count() === 0, "Requires a published public product")
  const product = products.last()
  await product.scrollIntoViewIfNeeded()
  const catalogScroll = await page.evaluate(() => window.scrollY)
  expect(catalogScroll).toBeGreaterThan(0)
  const href = await product.getAttribute("href")
  await page.evaluate(() => {
    window.productAnimations = []
    document.addEventListener("animationstart", event => {
      if (["pride-product-fade-out", "pride-catalog-slide"].includes(event.animationName)) {
        window.productAnimations.push({
          name: event.animationName,
          layer: event.pseudoElement,
          direction: getComputedStyle(document.documentElement, event.pseudoElement).animationDirection,
        })
      }
    })
  })

  await product.click()
  await expect(page).toHaveURL(browserBaseURL + href)
  await expect.poll(() => page.evaluate(() => window.productAnimations)).toEqual(expect.arrayContaining([
    { name: "pride-catalog-slide", layer: "::view-transition-new(pride-product-panel)", direction: "normal" },
    { name: "pride-product-fade-out", layer: "::view-transition-old(root)", direction: "normal" },
  ]))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await page.waitForFunction(() => !document.documentElement.matches(":active-view-transition"))
  await page.evaluate(() => { window.productAnimations = [] })

  await page.getByRole("link", { name: "Все товары" }).click()
  await expect(page).toHaveURL(browserBaseURL + "/products")
  await expect.poll(() => page.evaluate(() => window.productAnimations)).toEqual(expect.arrayContaining([
    { name: "pride-catalog-slide", layer: "::view-transition-old(pride-product-panel)", direction: "reverse" },
    { name: "pride-product-fade-out", layer: "::view-transition-old(root)", direction: "normal" },
  ]))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(catalogScroll)
})

test("reduced motion leaves product navigation instant", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(browserBaseURL + "/products")
  const products = page.locator("a.pride-product-link")
  test.skip(await products.count() === 0, "Requires a published public product")
  await page.evaluate(() => {
    window.viewAnimations = []
    document.addEventListener("animationstart", event => {
      if (event.pseudoElement.startsWith("::view-transition")) window.viewAnimations.push(event.animationName)
    })
  })
  const href = await products.first().getAttribute("href")
  await products.first().click()
  await expect(page).toHaveURL(browserBaseURL + href)
  await page.waitForFunction(() => !document.documentElement.matches(":active-view-transition"))
  await page.getByRole("link", { name: "Все товары" }).click()
  await expect(page).toHaveURL(browserBaseURL + "/products")
  await page.waitForFunction(() => !document.documentElement.matches(":active-view-transition"))
  expect(await page.evaluate(() => window.viewAnimations)).toEqual([])
})

test("a guest can favorite a product by keyboard without opening it and filter the saved selection", async ({ page }) => {
  const catalog = browserBaseURL + "/products"
  await page.goto(catalog)
  const heart = page.getByRole("button", { name: /^Избранное: / }).first()
  await expect(heart).toBeEnabled()
  await heart.focus()
  await expect(heart).toBeFocused()
  await expect(heart).toHaveCSS("outline-style", "solid")
  await page.keyboard.press("Space")
  await expect(heart).toHaveAttribute("aria-pressed", "true")
  await expect(page).toHaveURL(catalog)

  await page.reload()
  const filter = page.getByRole("link", { name: "Избранное", exact: true })
  await filter.click()
  await expect(page).toHaveURL(catalog + "?favorites=1")
  await expect(filter).toHaveAttribute("aria-current", "page")
  await expect(page.getByRole("button", { name: /^Избранное: / })).toHaveCount(1)
  await expect(heart).toHaveAttribute("aria-pressed", "true")
  await heart.click()
  await expect(page.getByRole("status")).toHaveText("Нет товаров в избранном.")
  await expect(page).toHaveURL(catalog + "?favorites=1")
})

test("contacts overlay the landing page and close on Escape or an outside click", async ({ page }) => {
  await page.setViewportSize({ width: 1728, height: 900 })
  await page.goto(browserBaseURL)
  const button = page.getByRole("button", { name: "Контакты" })
  const panel = page.locator(".header-contacts .header-panel")
  await expect(button).toHaveCSS("width", "87px")
  await button.hover()
  await expect(panel).toBeVisible()
  expect(await panel.boundingBox()).toEqual({ x: 264, y: 57, width: 151, height: 201 })
  await panel.getByRole("link").first().hover()
  await expect(panel).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(panel).toBeHidden()
  await button.press("Enter")
  await page.keyboard.press("Tab")
  await expect(panel.getByRole("link").first()).toBeFocused()
  await page.mouse.click(10, 300)
  await expect(panel).toBeHidden()
  expect(await page.evaluate(() => scrollY)).toBe(0)
})
