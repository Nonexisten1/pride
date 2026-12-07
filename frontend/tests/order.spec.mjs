import { expect, test } from "@playwright/test"
import { browserBaseURL, readBrowserFixtures, signIn } from "./browser-helpers.mjs"

test.use({ baseURL: browserBaseURL })

test("buyers approve an addition and see a minimum-value order move from submission to shipment", async ({ page: buyer, browser, baseURL }) => {
  test.setTimeout(90_000)
  const { approvedBuyer, secondBuyer, managers, orderLines } = readBrowserFixtures()
  const [confirmingManager, proposingManager] = managers ?? []
  if (!approvedBuyer || !secondBuyer || !proposingManager || !confirmingManager || orderLines?.length !== 2) {
    throw new Error("Regenerate the order fixtures with bun run test:admission:setup")
  }
  const [pennyLine, otherLine] = orderLines

  const orderId = await test.step("The buyer finishes a two-line order at the exact minimum", async () => {
    await signIn(buyer, "/login", approvedBuyer.email, approvedBuyer.password)
    await buyer.getByRole("link", { name: "Открыть каталог" }).click()
    const draft = buyer.getByRole("region", { name: "Заявка на заказ" })
    const submit = draft.getByRole("button", { name: "Отправить заявку" })
    const addPenny = buyer.getByRole("button", { name: `Добавить: ${pennyLine}`, exact: true })
    await addPenny.click()
    await buyer.getByRole("button", { name: `Добавить: ${otherLine}`, exact: true }).click()
    await expect(draft.getByText(/По каталогу 149\s999,99\s₽/)).toBeVisible()
    await expect(draft.getByRole("status")).toHaveText(/осталось 0,01\s₽/)
    await expect(submit).toBeDisabled()

    await addPenny.click()
    await expect(draft.getByRole("spinbutton", { name: `Количество: ${pennyLine}` })).toHaveValue("2")
    await buyer.goto("/account")
    await buyer.getByRole("button", { name: "Выйти" }).click()
    await signIn(buyer, "/login", secondBuyer.email, secondBuyer.password)
    await buyer.getByRole("link", { name: "Открыть каталог" }).click()
    await expect(draft.getByText("Добавьте нужные варианты из каталога.")).toBeVisible()
    await buyer.goto("/account")
    await buyer.getByRole("button", { name: "Выйти" }).click()
    await signIn(buyer, "/login", approvedBuyer.email, approvedBuyer.password)
    await buyer.getByRole("link", { name: "Открыть каталог" }).click()
    await expect(draft.getByRole("spinbutton", { name: `Количество: ${pennyLine}` })).toHaveValue("2")
    await expect(draft.getByText(/По каталогу 150\s000,00\s₽/)).toBeVisible()
    await expect(submit).toBeEnabled()
    await submit.click()
    await draft.getByRole("link", { name: "Открыть заявку" }).click()
    await expect(buyer.getByRole("heading", { name: "Заявка отправлена" })).toBeVisible()
    await expect(buyer.getByText(/Итого 150\s000,00\s₽/)).toBeVisible()
    await expect(buyer.getByRole("listitem").filter({ hasText: pennyLine })).toContainText(/2 шт\. × 0,01\s₽/)
    await expect(buyer.getByRole("listitem").filter({ hasText: otherLine })).toContainText(/1 шт\. × 149\s999,98\s₽/)
    return new URL(buyer.url()).pathname.split("/").at(-1)
  })

  const manager = await browser.newPage({ baseURL })
  const colleague = await browser.newPage({ baseURL })
  const nextManager = await browser.newPage({ baseURL })
  try {
    await test.step("The manager and the second buyer open the same order", async () => {
      await signIn(manager, "/staff/login", proposingManager.email, proposingManager.password)
      await manager.getByRole("link", { name: "Заказы покупателей" }).click()
      await manager.getByRole("link", { name: `Заявка ${orderId}`, exact: true }).click()
      await signIn(colleague, "/login", secondBuyer.email, secondBuyer.password)
      await colleague.getByRole("link", { name: "Мои заявки" }).click()
      await colleague.getByRole("link", { name: `Заявка ${orderId}`, exact: true }).click()
      await expect(colleague.getByRole("heading", { name: "Заявка отправлена" })).toBeVisible()
    })

    await test.step("The buyer accepts the manager's proposal and sees the revised order total", async () => {
      await manager.getByRole("button", { name: "Открыть каталог товаров" }).click()
      await manager.getByRole("button", { name: `Добавить ${pennyLine}`, exact: true }).click()
      await manager.getByRole("button", { name: "Отправить предложение" }).click()
      await expect(manager.getByText("Дополнительные позиции ожидают согласования.")).toBeVisible()
      await expect(manager.getByRole("button", { name: "Подтвердить заявку" })).toHaveCount(0)

      await buyer.reload()
      await expect(buyer.getByText(/Стоимость дополнений 0,01\s₽/)).toBeVisible()
      await expect(buyer.getByText(/Итого 150\s000,00\s₽/)).toBeVisible()
      await buyer.getByRole("button", { name: "Принять предложение" }).click()
      await expect(buyer.getByText("Дополнительные позиции приняты и включены в итог.")).toBeVisible()
      await expect(buyer.getByText(/Итого 150\s000,01\s₽/)).toBeVisible()
      await expect(buyer.getByRole("listitem").filter({ hasText: pennyLine }).filter({ hasText: /3 шт\. × 0,01\s₽/ })).toHaveCount(1)

      await manager.reload()
      await expect(manager.getByText(/Итого 150\s000,01\s₽/)).toBeVisible()
    })

    await test.step("Another manager confirms, records documents and payment, and marks shipment", async () => {
      await signIn(nextManager, "/staff/login", confirmingManager.email, confirmingManager.password)
      await expect(nextManager).toHaveURL(/\/staff$/)
      await nextManager.goto(`/staff/orders/${orderId}`)
      await nextManager.getByRole("button", { name: "Подтвердить заявку" }).click()
      await expect(nextManager.getByRole("heading", { name: "Заказ создан" })).toBeVisible()
      await expect(nextManager.getByText(confirmingManager.email, { exact: true })).toBeVisible()
      await colleague.reload()
      await expect(colleague.getByRole("heading", { name: "Заказ создан" })).toBeVisible()
      await expect(colleague.getByText(confirmingManager.email, { exact: true })).toHaveCount(0)

      const documentsNotice = `Заказ ${orderId}: менеджер отправил документы на рабочую почту`
      await nextManager.getByRole("button", { name: "Отметить отправку документов" }).click()
      await expect(nextManager.getByText(documentsNotice, { exact: true })).toBeVisible()
      await expect(nextManager.getByRole("heading", { name: "Заказ создан" })).toBeVisible()

      await nextManager.getByRole("button", { name: "Отметить получение оплаты" }).click()
      await expect(nextManager.getByRole("heading", { name: "Оплачен" })).toBeVisible()
      await colleague.reload()
      await expect(colleague.getByRole("heading", { name: "Оплачен" })).toBeVisible()

      await nextManager.getByRole("button", { name: "Отметить отправку заказа" }).click()
      await expect(nextManager.getByRole("heading", { name: "Отправлен" })).toBeVisible()
      await colleague.reload()
      await expect(colleague.getByRole("heading", { name: "Отправлен" })).toBeVisible()
      await expect(colleague.getByText(documentsNotice, { exact: true })).toBeVisible()
      await expect(colleague.getByText(`Заказ ${orderId}: Отправлен`, { exact: true })).toBeVisible()
    })
  } finally {
    await Promise.all([manager.close(), colleague.close(), nextManager.close()])
  }
})
