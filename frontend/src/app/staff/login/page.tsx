import { LoginForm } from "../../forms"

export default async function StaffLogin({ searchParams }: { searchParams?: Promise<{ password?: string }> } = {}) {
  return <section className="max-w-lg">
    <h1>Вход для сотрудников</h1>
    {(await searchParams)?.password === "changed" && <p role="status">Пароль обновлён. Войдите с новым паролем.</p>}
    <LoginForm role="user" />
    <p className="mt-4"><a href="/forgot-password?role=staff">Забыли пароль?</a></p>
  </section>
}
