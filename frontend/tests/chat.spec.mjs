import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { browserBaseURL, readBrowserFixtures, signIn } from "./browser-helpers.mjs"

test.use({ baseURL: browserBaseURL })

test("another manager downloads the XLSX uploaded by the buyer", async ({ page: buyer, browser, baseURL }) => {
  const { approvedBuyer, managers } = readBrowserFixtures()
  const managerAccount = managers?.[1]
  if (!approvedBuyer || !managerAccount) {
    throw new Error("Regenerate the chat fixtures with bun run test:admission:setup")
  }
  const workbook = await readFile(new URL("../../backend/tests/fixtures/chat.xlsx", import.meta.url))
  const filename = `chat-${randomUUID()}.xlsx`
  const attachmentName = `Скачать ${filename}`

  await signIn(buyer, "/login", approvedBuyer.email, approvedBuyer.password)
  await buyer.getByRole("link", { name: "Переписка компании" }).click()
  await buyer.getByLabel("Вложение").setInputFiles({
    name: filename,
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: workbook,
  })
  await buyer.getByRole("button", { name: "Отправить", exact: true }).click()
  await expect(buyer.getByRole("link", { name: attachmentName, exact: true })).toBeVisible()

  const manager = await browser.newPage({ baseURL })
  try {
    await signIn(manager, "/staff/login", managerAccount.email, managerAccount.password)
    await manager.getByRole("link", { name: "Реестр компаний" }).click()
    await manager.getByLabel("Email", { exact: true }).fill(approvedBuyer.email)
    await manager.getByRole("button", { name: "Найти", exact: true }).click()
    await expect(manager.getByText(approvedBuyer.email, { exact: true })).toBeVisible()
    await manager.getByRole("listitem").filter({ hasText: approvedBuyer.email }).getByRole("link").click()
    await manager.getByRole("link", { name: "Переписка компании" }).click()
    const [download] = await Promise.all([
      manager.waitForEvent("download"),
      manager.getByRole("link", { name: attachmentName, exact: true }).click(),
    ])
    expect(download.suggestedFilename()).toBe(filename)
    expect(await readFile(await download.path())).toEqual(workbook)
  } finally {
    await manager.close()
  }
})
