import { expect, test } from "@playwright/test"
import { browserBaseURL, readBrowserFixtures, signIn } from "./browser-helpers.mjs"

test.use({ baseURL: browserBaseURL })

test("only administrators can open and filter the mail log", async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000)
  await signIn(page, "/staff/login", process.env.SMOKE_ADMIN_EMAIL, process.env.SMOKE_ADMIN_PASSWORD)
  await page.getByRole("link", { name: "Журнал отправлений" }).click()
  await expect(page.getByRole("heading", { name: "Журнал отправлений" })).toBeVisible()
  await page.getByLabel("Получатель").fill("missing-mail-log@example.test")
  await page.getByLabel("Статус").selectOption("sent")
  await page.getByRole("button", { name: "Найти" }).click()
  await expect(page).toHaveURL(/status=sent/)
  await expect(page.getByText("Отправлений не найдено.")).toBeVisible()

  const manager = await browser.newPage({ baseURL })
  try {
    const account = readBrowserFixtures().managers[0]
    await signIn(manager, "/staff/login", account.email, account.password)
    await manager.waitForURL("**/staff")
    await expect(manager.getByRole("link", { name: "Журнал отправлений" })).toHaveCount(0)
    await manager.goto("/staff/mail-log")
    await expect(manager.getByText("404", { exact: true })).toBeVisible()
    await expect(manager.getByRole("article")).toHaveCount(0)
  } finally {
    await manager.close()
  }
})
