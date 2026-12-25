import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { browserBaseURL, readBrowserFixtures, signIn } from "./browser-helpers.mjs"

test.use({ baseURL: browserBaseURL })

test("manager downloads buyer attachments and replies to the open chat without reload", async ({ page: buyer, browser, baseURL }) => {
  const { approvedBuyer, managers } = readBrowserFixtures()
  const managerAccount = managers?.[1]
  if (!approvedBuyer || !managerAccount) {
    throw new Error("Regenerate the chat fixtures with bun run test:admission:setup")
  }
  const workbook = await readFile(new URL("../../backend/tests/fixtures/chat.xlsx", import.meta.url))
  const filename = `chat-${randomUUID()}.xlsx`
  const attachmentName = `Скачать ${filename}`

  await signIn(buyer, "/login", approvedBuyer.email, approvedBuyer.password)
  await buyer.locator(".pride-nav").getByRole("link", { name: "Сообщения" }).click()
  const word = await readFile(new URL("../../backend/tests/fixtures/chat.docx", import.meta.url))
  const second = `chat-${randomUUID()}.docx`
  await buyer.getByLabel("Вложение").setInputFiles([{
    name: filename,
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: workbook,
  }, {name: second, mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: word}])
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
    const [document] = await Promise.all([
      manager.waitForEvent("download"),
      manager.getByRole("link", { name: `Скачать ${second}`, exact: true }).click(),
    ])
    expect(await readFile(await document.path())).toEqual(word)

    const reply = randomUUID()
    await manager.getByLabel("Сообщение", { exact: true }).fill(reply)
    await manager.getByRole("button", { name: "Отправить", exact: true }).click()
    await expect(buyer.getByText(reply, { exact: true })).toBeVisible({ timeout: 15000 })
  } finally {
    await manager.close()
  }
})

test('live counter synchronizes two devices after visible reading', async ({ page, browser, baseURL }) => {
  test.setTimeout(90000)
  const { approvedBuyer, secondBuyer } = readBrowserFixtures()
  const device = await browser.newPage({ baseURL })
  const sender = await browser.newPage({ baseURL })
  const text = randomUUID()
  try {
    const connection = page.waitForEvent('websocket', ws => ws.url().includes('/chat-live'))
    await signIn(page, '/login', approvedBuyer.email, approvedBuyer.password)
    await connection
    await signIn(sender, '/login', secondBuyer.email, secondBuyer.password)
    await sender.locator(".pride-nav").getByRole('link', { name: 'Сообщения' }).click()
    await sender.getByLabel('Сообщение', { exact: true }).fill(text)
    await sender.getByRole('button', { name: 'Отправить', exact: true }).click()
    const count = page.locator('[aria-label^="Непрочитанных сообщений:"]')
    await expect(count).toBeVisible({ timeout: 15000 })
    const before = Number(await count.textContent())
    await device.addInitScript(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args)
          if (this.url.includes('/chat-live')) window.chatSocket = this
        }
      }
    })
    await signIn(device, '/login', approvedBuyer.email, approvedBuyer.password)
    await device.locator(".pride-nav").getByRole('link', { name: 'Сообщения' }).click()
    await device.getByText(text).scrollIntoViewIfNeeded()
    await device.waitForFunction(() => window.chatSocket?.readyState === WebSocket.OPEN)
    const reconnect = device.waitForEvent('websocket', ws => ws.url().includes('/chat-live'))
    await device.evaluate(() => window.chatSocket.close())
    await reconnect
    await expect(device.locator('[data-unread]').filter({hasText:text})).toHaveCount(1)
    await expect(count).toHaveText(String(before))
    await device.evaluate(() => {
      delete document.visibilityState
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect.poll(async () => Number((await count.allTextContents())[0] ?? 0), { timeout: 15000 }).toBeLessThan(before)
  } finally {
    await device.close()
    await sender.close()
  }
})

test('manager explicitly selects recipients and retries without posting twice', async ({ page }) => {
  const { approvedBuyer, secondBuyer, managers } = readBrowserFixtures()
  const text = randomUUID()
  await signIn(page, '/staff/login', managers[0].email, managers[0].password)
  await page.getByRole('link', {name:'Реестр компаний'}).click()
  await page.getByLabel('Email', {exact:true}).fill(approvedBuyer.email)
  await page.getByRole('button', {name:'Найти',exact:true}).click()
  await page.getByRole('listitem').filter({hasText:approvedBuyer.email}).getByRole('link').click()
  await page.getByRole('link', {name:'Переписка компании'}).click()
  const toggle = page.getByLabel('Продублировать на почту')
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  const form = page.locator('form').filter({has:toggle})
  await form.getByLabel(approvedBuyer.email).check()
  await form.getByLabel(secondBuyer.email).uncheck()
  await form.getByLabel('Сообщение', { exact:true }).fill(text)
  await form.getByRole('button',{name:'Отправить', exact:true}).click()
  await expect(toggle).not.toBeChecked()
  const item = page.getByRole('listitem').filter({hasText:text})
  await item.getByText('Копии на почту').click()
  await expect(item.locator('details > p')).toContainText(approvedBuyer.email)
  await item.getByLabel(approvedBuyer.email).check()
  await item.getByLabel(secondBuyer.email).uncheck()
  await item.getByRole('button',{name:'Отправить копию'}).click()
  await expect(item.locator('details > p')).toHaveCount(2)
  await expect(item).toHaveCount(1)
})
