import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { expect, test } from "@playwright/test"

const frontend = new URL(process.env.FRONTEND_SMOKE_URL ?? "http://127.0.0.1:3000")
if (frontend.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(frontend.hostname) ||
  frontend.username || frontend.password) {
  throw new Error("The company admission test requires a local HTTP frontend")
}
test.use({ baseURL: frontend.origin, timezoneId: "Europe/Moscow" })

async function signIn(page, path, email, password) {
  await page.goto(path)
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Пароль", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Войти", exact: true }).click()
}

async function submitApplication(page, company, email) {
  const tomorrowInMoscow = new Date(Date.now() + (24 + 3) * 60 * 60 * 1000)
  while ([0, 6].includes(tomorrowInMoscow.getUTCDay())) {
    tomorrowInMoscow.setUTCDate(tomorrowInMoscow.getUTCDate() + 1)
  }

  await page.goto("/apply")
  const submit = page.getByRole("button", { name: "Отправить заявку" })
  await expect(submit).toBeEnabled()
  await page.getByLabel("Имя и фамилия").fill("Тестовый покупатель")
  await page.getByLabel("Телефон").fill("+79990001001")
  await page.getByLabel("Название компании").fill(company)
  await page.getByLabel("Должность").fill("Закупщик")
  await page.getByLabel("Город или регион").fill("Москва")
  await page.getByLabel("Рабочий email").fill(email)
  await page.getByLabel("Дата", { exact: true }).fill(tomorrowInMoscow.toISOString().slice(0, 10))
  await page.getByLabel("С", { exact: true }).fill("11:00")
  await page.getByLabel("До", { exact: true }).fill("12:00")
  await submit.click()
  await expect(page.getByRole("status")).toContainText("Заявка отправлена")
}

async function copyInvitation(manager, email) {
  await manager.getByLabel("Email сотрудника").fill(email)
  await manager.getByRole("button", { name: "Выдать приглашение", exact: true }).click()
  await expect(manager.getByText(`Для ${email}, действует до`, { exact: false })).toBeVisible()
  await manager.getByRole("button", { name: "Скопировать приглашение" }).click()
  await expect(manager.getByText("Приглашение скопировано.", { exact: true })).toBeVisible()
  const invitation = await manager.evaluate(() => navigator.clipboard.readText())
  const prefix = new URL("/activate#", manager.url()).href
  const link = invitation.split(/\s+/).find(word => word.startsWith(prefix))
  if (!link) throw new Error("Invitation link is missing from the clipboard")
  return link
}

async function activateAndSignIn(page, link, email, company) {
  const password = `Test-${randomUUID()}`
  await page.goto(link)
  await page.getByLabel("Новый пароль").fill(password)
  await page.getByLabel("Повторите пароль").fill(password)
  await page.getByRole("button", { name: "Установить пароль и войти" }).click()
  const heading = page.getByRole("heading", { name: company, exact: true })
  await expect(heading).toBeVisible()
  await page.getByRole("button", { name: "Выйти" }).click()
  await expect(page).toHaveURL(/\/login$/)
  await signIn(page, "/login", email, password)
  await expect(heading).toBeVisible()
}

test("company admission keeps the second buyer active after revoking the first", async ({ browser, baseURL, page: firstBuyer }) => {
  test.setTimeout(90_000)
  const fixturePath = process.env.FRONTEND_SMOKE_FIXTURE_PATH
  const adminEmail = process.env.SMOKE_ADMIN_EMAIL
  const adminPassword = process.env.SMOKE_ADMIN_PASSWORD
  if (!fixturePath || !adminEmail || !adminPassword) {
    throw new Error("Set FRONTEND_SMOKE_FIXTURE_PATH, SMOKE_ADMIN_EMAIL and SMOKE_ADMIN_PASSWORD")
  }
  const managerAccount = JSON.parse(readFileSync(fixturePath, "utf8")).managers?.[0]
  if (!managerAccount?.email || !managerAccount.password) throw new Error("A manager fixture is required")
  const run = randomUUID()
  const company = `Тестовая компания ${run}`
  const firstEmail = `buyer-one-${run}@example.test`
  const secondEmail = `buyer-two-${run}@example.test`

  await test.step("Buyer submits the company application", async () => {
    await submitApplication(firstBuyer, company, firstEmail)
  })

  await test.step("Administrator assigns the application to the manager", async () => {
    const admin = await browser.newPage({ baseURL })
    try {
      await signIn(admin, "/staff/login", adminEmail, adminPassword)
      await admin.getByRole("link", { name: company, exact: true }).click()
      await expect(admin.getByText("Ожидает решения", { exact: true })).toBeVisible()
      await admin.getByLabel("Ответственный менеджер").selectOption({ label: managerAccount.email })
      await admin.getByRole("button", { name: "Назначить" }).click()
      await expect(admin.getByRole("button", { name: "Одобрить" })).toBeVisible()
    } finally {
      await admin.close()
    }
  })

  const manager = await browser.newPage({ baseURL, permissions: ["clipboard-read", "clipboard-write"] })
  const secondBuyer = await browser.newPage({ baseURL })
  try {
    await test.step("Manager approves the company and invites both buyers", async () => {
      await signIn(manager, "/staff/login", managerAccount.email, managerAccount.password)
      await manager.getByRole("link", { name: company, exact: true }).click()
      await manager.getByRole("button", { name: "Одобрить" }).click()
      await expect(manager.getByText("Одобрена", { exact: true })).toBeVisible()
      await activateAndSignIn(firstBuyer, await copyInvitation(manager, firstEmail), firstEmail, company)
      await activateAndSignIn(secondBuyer, await copyInvitation(manager, secondEmail), secondEmail, company)
    })

    await test.step("Revoking the first buyer invalidates their open session only", async () => {
      await manager.reload()
      const member = email => manager.getByRole("listitem").filter({ hasText: email })
      await expect(member(firstEmail).getByText("Активен")).toBeVisible()
      await expect(member(secondEmail).getByText("Активен")).toBeVisible()
      manager.once("dialog", dialog => dialog.accept())
      await member(firstEmail).getByRole("button", { name: "Отключить доступ" }).click()
      await expect(member(firstEmail).getByText("Доступ отключён")).toBeVisible()
      await expect(member(secondEmail).getByText("Активен")).toBeVisible()
      await firstBuyer.reload()
      await expect(firstBuyer).toHaveURL(/\/login$/)
      await secondBuyer.reload()
      await expect(secondBuyer.getByRole("heading", { name: company, exact: true })).toBeVisible()
    })
  } finally {
    await Promise.all([manager.close(), secondBuyer.close()])
  }
})
