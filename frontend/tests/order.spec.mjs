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
    const openProduct = async line => {
      const title = line.split(" · ")[0]
      await buyer.locator("a.pride-product-link").filter({ has: buyer.getByRole("heading", { name: title, exact: true }) }).click()
      await buyer.getByRole("button", { name: `В корзину: ${line}`, exact: true }).click()
    }
    await buyer.getByRole("link", { name: "Открыть каталог" }).click()
    await openProduct(pennyLine)
    const draft = buyer.getByRole("region", { name: "Заявка на заказ" })
    const submit = draft.getByRole("button", { name: /^(Отправить заявку|Сформировать счёт)$/ })
    await expect(draft.getByRole("spinbutton", { name: `Количество ТП: ${pennyLine}` })).toHaveValue("1")
    await buyer.getByRole("link", { name: "Все товары" }).click()
    await openProduct(otherLine)
    await expect(draft.getByText(/По каталогу 149\s999,99\s₽/)).toBeVisible()
    await expect(draft.getByRole("status")).toHaveText(/осталось 0,01\s₽/)
    await expect(submit).toBeDisabled()

    await draft.getByRole("link", { name: "Открыть корзину" }).click()
    await expect(buyer).toHaveURL(/\/cart$/)
    const pennyQuantity = draft.getByRole("spinbutton", { name: `Количество ТП: ${pennyLine}` })
    await expect(pennyQuantity).toBeEnabled()
    await pennyQuantity.fill("2")
    await pennyQuantity.press("Enter")
    await expect(draft.getByText(/К оплате: 150\s000,00\s₽/)).toBeVisible()

    const otherDevice = await browser.newPage({ baseURL })
    try {
      await signIn(otherDevice, "/login", approvedBuyer.email, approvedBuyer.password)
      await otherDevice.locator(".pride-nav").getByRole("link", { name: "Корзина", exact: true }).click()
      await expect(otherDevice.getByRole("spinbutton", { name: `Количество ТП: ${pennyLine}` })).toHaveValue("2")
    } finally {
      await otherDevice.close()
    }

    await buyer.getByRole("link", { name: "Личная информация", exact: true }).click()
    await buyer.getByRole("button", { name: "Профиль" }).click()
    await buyer.getByRole("button", { name: "Выход" }).click()
    await signIn(buyer, "/login", secondBuyer.email, secondBuyer.password)
    await buyer.locator(".pride-nav").getByRole("link", { name: "Корзина", exact: true }).click()
    await expect(draft.getByText("Добавьте нужные варианты из каталога.")).toBeVisible()
    await buyer.getByRole("link", { name: "Личная информация", exact: true }).click()
    await buyer.getByRole("button", { name: "Профиль" }).click()
    await buyer.getByRole("button", { name: "Выход" }).click()
    await signIn(buyer, "/login", approvedBuyer.email, approvedBuyer.password)
    await buyer.locator(".pride-nav").getByRole("link", { name: "Корзина", exact: true }).click()
    await expect(pennyQuantity).toHaveValue("2")
    await expect(submit).toBeEnabled()
    await submit.click()
    await draft.getByRole("link", { name: "Открыть заявку" }).click()
    await expect(buyer.getByRole("heading", { name: "Заявка отправлена" })).toBeVisible()
    await expect(buyer.getByText(/Итого 150\s000,00\s₽/)).toBeVisible()
    await expect(buyer.getByRole("listitem").filter({ hasText: pennyLine })).toContainText(/Коробок: 2 · 0,01\s₽ за коробку/)
    await expect(buyer.getByRole("listitem").filter({ hasText: otherLine })).toContainText(/Коробок: 1 · 149\s999,98\s₽ за коробку/)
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
      await colleague.getByRole("link", { name: "Мои заказы" }).click()
      await expect(colleague).toHaveURL(/\/orders$/)
      await colleague.locator(`a[href="/orders/${orderId}"]`).click()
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
      await expect(buyer.getByRole("listitem").filter({ hasText: pennyLine }).filter({ hasText: /Коробок: 3 · 0,01\s₽ за коробку/ })).toHaveCount(1)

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

test("email preferences are personal and do not filter company chat", async ({ page, browser, baseURL }) => {
  const { approvedBuyer, secondBuyer, managers } = readBrowserFixtures()
  const open = async (target, user, path = "/login") => {
    await signIn(target, path, user.email, user.password)
    await target.getByRole("link", { name: "Уведомления" }).click()
  }
  await open(page, approvedBuyer)
  await page.getByRole("combobox").selectOption("all")
  await page.getByLabel("Получение оплаты").uncheck()
  await page.getByRole("button", { name: "Сохранить" }).click()
  await expect(page.getByRole("status")).toHaveText("Настройки сохранены.")
  await page.reload()
  await expect(page.getByLabel("Получение оплаты")).not.toBeChecked()
  const colleague = await browser.newPage({ baseURL })
  const staff = await browser.newPage({ baseURL })
  try {
    await open(colleague, secondBuyer)
    await expect(colleague.getByRole("combobox")).toHaveValue("mine")
    await expect(colleague.getByLabel("Получение оплаты")).toBeChecked()
    await Promise.all([page.goto("/chat"), colleague.goto("/chat")])
    expect(await page.locator("ol li").allTextContents()).toEqual(await colleague.locator("ol li").allTextContents())
    await open(staff, managers[0], "/staff/login")
    await expect(staff.getByLabel("Заявки на сотрудничество")).toBeChecked()
    await expect(staff.getByRole("combobox")).toHaveCount(0)
  } finally {
    await colleague.close()
    await staff.close()
  }
})

test("buyer navigation keeps the active section across browser history and signs out", async ({ page }) => {
  const { approvedBuyer } = readBrowserFixtures()
  await signIn(page, "/login", approvedBuyer.email, approvedBuyer.password)
  const menu = page.getByRole("navigation", { name: "Разделы кабинета компании" })
  const active = menu.locator('[aria-current="page"]')
  await expect(active).toHaveText("Личная информация")
  for (const width of [1728, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    const sidebar = await menu.boundingBox()
    const heading = await page.getByRole("heading", { level: 1 }).boundingBox()
    expect(sidebar.x + sidebar.width).toBeLessThan(heading.x)
  }
  await menu.getByRole("link", { name: "Мои заказы" }).press("Enter")
  await expect(active).toHaveText("Мои заказы")
  await page.goBack()
  await expect(active).toHaveText("Личная информация")
  await page.goForward()
  await expect(active).toHaveText("Мои заказы")
  await page.getByRole("button", { name: "Профиль" }).click()
  await page.getByRole("button", { name: "Выход" }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.goto("/orders")
  await expect(page).toHaveURL(/\/login$/)
})
