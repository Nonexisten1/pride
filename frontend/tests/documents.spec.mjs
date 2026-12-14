import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { browserBaseURL, readBrowserFixtures, signIn } from "./browser-helpers.mjs"

test.use({ baseURL: browserBaseURL })

test("replacing and cancelling a document revokes buyer downloads but retains manager history", async ({ page, browser, baseURL }) => {
  test.setTimeout(90000)
  const { approvedBuyer, managers } = readBrowserFixtures()
  const manager = managers[1]
  await signIn(page, "/staff/login", manager.email, manager.password)
  await page.getByRole("link", { name: "Реестр компаний" }).click()
  await page.getByLabel("Email", { exact: true }).fill(approvedBuyer.email)
  await page.getByRole("button", { name: "Найти", exact: true }).click()
  await page.getByRole("listitem").filter({ hasText: approvedBuyer.email }).getByRole("link").click()
  await page.getByRole("link", { name: "Документы", exact: true }).click()
  await page.getByText("Добавить документ", { exact: true }).first().click()
  const form = page.locator("details[open] form").first()
  const serial = randomUUID()
  const bytes = await readFile(new URL("../../backend/tests/fixtures/chat.xlsx", import.meta.url))
  const file = { name: `Акт-${serial}.xlsx`, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: bytes }
  await form.locator('input[type="file"]').setInputFiles(file)
  await expect(form.locator('select')).toHaveValue('Акт')
  await form.getByLabel("Номер").fill(serial)
  await form.getByLabel(approvedBuyer.email).check()
  await form.getByLabel("Уже отправлено вручную").check()
  await form.getByRole('button',{name:'Добавить документ'}).click()
  const card = page.getByRole('article').filter({ hasText: serial })
  await expect(card).toBeVisible()
  const buyer = await browser.newPage({ baseURL })
  try {
    await signIn(buyer, '/login', approvedBuyer.email, approvedBuyer.password)
    await buyer.getByRole('link',{ name:'Документы', exact:true }).click()
    await expect(buyer).toHaveURL(/\/documents$/)
    const buyerCard = buyer.getByRole('article').filter({ hasText: serial })
    await expect(buyerCard).toBeVisible()
    const download = buyerCard.getByRole('link',{name:/Скачать/})
    await expect(download).toBeVisible()
    const first = await download.getAttribute('href')
    expect(await (await buyer.request.get(first)).body()).toEqual(bytes)
    await card.getByText('Редактировать и отправить').click()
    await card.locator('input[type="file"]').setInputFiles({...file,name:`Акт-${serial}-2.xlsx`})
    await card.getByRole('button',{name:'Заменить файл'}).click()
    await expect(card.getByRole('link',{name:/Скачать/})).toHaveCount(2)
    expect((await buyer.request.get(first)).status()).toBe(404)
    await buyer.reload({waitUntil:'domcontentloaded',timeout:15000})
    await expect(buyerCard).toContainText("Версия 2")
    await expect(download).toBeVisible()
    const second = await download.getAttribute('href')
    expect(second).toContain('version=2')
    await card.getByLabel('Закрыть скачивание').check({timeout:10000})
    await card.getByRole('button',{name:'Аннулировать документ'}).click({timeout:10000})
    await expect(card.getByRole('heading')).toContainText('Аннулирован')
    expect((await buyer.request.get(second)).status()).toBe(404)
  } finally { await buyer.close() }
})
