"use client"

import Image from "next/image"
import { useState } from "react"

const slides = [
  {
    id: "spa",
    title: "Pride Spa",
    description: "Идеальное сочетание бережного ухода, комфорта и приятных ощущений. Превратите ежедневные водные процедуры в настоящий ритуал расслабления и заботы о себе.",
  },
  {
    id: "professional",
    title: "Pride Professional",
    description: "Разработана с учётом высоких требований специалистов к качеству, эффективности и комфорту в работе. Надёжные материалы и продуманные характеристики обеспечивают удобство использования и безупречный результат.",
  },
  {
    id: "all-in",
    title: "All In",
    description: "Линейка для тех, кто любит стиль в мелочах. Большие упаковки, эстетичный дизайн, практичное наполнение и высокое качество.",
  },
]

export function HomeBanner() {
  const [active, setActive] = useState(0)

  function move(step: number) {
    setActive(index => (index + step + slides.length) % slides.length)
  }

  return <section className="pride-banner" aria-label="Линейки продукции">
    <div className="pride-banner-slides" aria-live="polite">
      {slides.map(({ id, title, description }, index) => <div
        key={id}
        className={`pride-banner-slide pride-banner-${id}`}
        aria-hidden={index !== active}
      >
        <Image src={`/pride-home/banner-${id}.webp`} alt="" fill unoptimized preload={index === 0} loading={index === 0 ? undefined : "eager"} />
        <div className="pride-wrap pride-banner-content">
          <div>
            <p className="pride-banner-title">{title}</p>
            <p>{description}</p>
          </div>
        </div>
      </div>)}
    </div>
    <div className="pride-wrap pride-banner-controls">
      <button type="button" className="pride-arrow" onClick={() => move(-1)} aria-label="Предыдущий баннер">
        <Image src="/pride-home/imgFrame10.svg" alt="" width={34} height={31} />
      </button>
      <button type="button" className="pride-arrow" onClick={() => move(1)} aria-label="Следующий баннер">
        <Image src="/pride-home/imgFrame10.svg" alt="" width={34} height={31} />
      </button>
    </div>
  </section>
}
