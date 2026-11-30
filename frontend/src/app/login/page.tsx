import { LoginForm } from "../forms"

export default function Login() {
  return <section className="max-w-lg">
    <h1>Вход покупателя</h1>
    <LoginForm role="customer" />
  </section>
}
