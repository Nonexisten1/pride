import { ApplicationForm } from "../forms"

export default function Apply() {
  return <div className="grid gap-10 lg:grid-cols-[1fr_1.45fr]">
    <section>
      <h1>Подключите компанию</h1>
      <p className="max-w-sm">Оставьте рабочие контакты. Менеджер свяжется с вами и после проверки пришлёт приглашение в портал.</p>
    </section>
    <ApplicationForm />
  </div>
}
