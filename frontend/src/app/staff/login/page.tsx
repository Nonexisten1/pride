import { LoginForm } from "../../forms"

export default function StaffLogin() {
  return <section className="max-w-lg">
    <h1>Вход для сотрудников</h1>
    <LoginForm role="user" />
  </section>
}
