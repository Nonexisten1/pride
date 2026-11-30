"use client"

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <section className="panel max-w-xl">
    <h1>Сервис недоступен</h1>
    <p className="mb-4">Попробуйте загрузить страницу ещё раз.</p>
    <button onClick={reset}>Повторить</button>
  </section>
}
