import { readFileSync } from "node:fs"

const frontend = new URL(process.env.FRONTEND_SMOKE_URL ?? "http://127.0.0.1:3000")
if (frontend.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(frontend.hostname) ||
  frontend.username || frontend.password) {
  throw new Error("Browser tests require a local HTTP frontend")
}
export const browserBaseURL = frontend.origin

export function readBrowserFixtures() {
  const fixturePath = process.env.FRONTEND_SMOKE_FIXTURE_PATH
  if (!fixturePath) throw new Error("Set FRONTEND_SMOKE_FIXTURE_PATH")
  return JSON.parse(readFileSync(fixturePath, "utf8"))
}

export async function signIn(page, path, email, password) {
  await page.goto(path)
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Пароль", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Войти", exact: true }).click()
}
