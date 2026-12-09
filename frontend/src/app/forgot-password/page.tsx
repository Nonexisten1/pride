import { RequestPasswordForm } from "../password-forms"

export default async function ForgotPassword({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const role = (await searchParams).role === "staff" ? "user" : "customer"
  return <section className="max-w-lg">
    <h1>Восстановление пароля</h1>
    {role === "user" && <p>Администраторы восстанавливают пароль через служебную админку Medusa.</p>}
    <RequestPasswordForm role={role} />
  </section>
}
