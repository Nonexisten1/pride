import { LoginForm } from "../forms"

export default async function Login({ searchParams }: { searchParams?: Promise<{ password?: string }> } = {}) {
  return <section className="max-w-lg">
    <h1>Вход покупателя</h1>
    {(await searchParams)?.password === "changed" && <p role="status">Пароль обновлён. Войдите с новым паролем.</p>}
    <LoginForm role="customer" />
    <p className="mt-4"><a href="/forgot-password">Забыли пароль?</a></p>
  </section>
}
