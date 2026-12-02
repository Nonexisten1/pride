import Image from "next/image"
import { HomeBanner } from "./home-banner"
import { HomeMap } from "./home-map"
import { PrideCatalogLink, RestoreHomeScroll } from "./pride-catalog-navigation"
import { PrideContacts } from "./pride-contacts"
import { PrideSite, prideAssets as assets } from "./pride-site"

const categories = [
  { name: "Хозяйственные", image: "img.png", description: "Используется для мытья посуды\nи поддержания чистоты в доме.\nЭргономичная упаковка.", href: "/products" as const },
  { name: "Для тела и бани", image: "img1.png", description: "Многообразие форм и цвета.\nБережный уход за любым типом\u00a0кожи." },
  { name: "Салфетки и тряпки", image: "img2.png", description: "Из вискозы, микрофибры,\nцеллюлозы, бамбукового волокна.\nДля влажной и сухой уборки." },
  { name: "Автомобильные", image: "img3.png", description: "Лучший выбор для любого авто.\nВысокое и деликатное очищение\nкузова, стёкол и дисков." },
]

const articles = [
  { title: "Защита ваших\nтруб от засоров", description: "фильтры для раковин - это незаменимый помощник на кухне и в ванной! Они не только удобно устанавливаются и легко очищаются, но и ..." },
  { title: "Сияние\nHome SPA", description: "Home SPA  Подарите себе мгновения роскоши с губкой для тела ‘Сияние’. Эта крупнопористая губка идеально подходит для мягкого и деликатного ..." },
  { title: "SANNUS\nPER AQUA", description: "Вы знаете что такое СПА? СПА – это международное понятие, означающее оздоровливающие и омолаживающие водные процедуры..." },
]

export default function Home() {
  return <PrideSite>
    <RestoreHomeScroll />
    <HomeBanner />

    <section className="pride-wrap" aria-labelledby="home-title">
      <h1 id="home-title" className="pride-catalog-title">Каталог товаров</h1>
      <div className="pride-categories">
        {categories.map(({ name, image, description, href }) => {
          const contents = <>
            <div className="pride-category-image">
              <Image src={assets + image} alt="" fill sizes="(max-width: 720px) 50vw, 388px" loading="eager" />
            </div>
            <h2>{name}</h2>
            <p>{description}</p>
          </>
          return href
            ? <PrideCatalogLink className="pride-category" key={name} href={href}>{contents}</PrideCatalogLink>
            : <article className="pride-category" key={name}>{contents}</article>
        })}
      </div>
    </section>

    <section className="pride-about" id="about" aria-labelledby="about-title">
      <div className="pride-wrap pride-about-grid">
        <div className="pride-about-logo"><Image src={assets + "imgVector3.svg"} alt="" width={476} height={403} /></div>
        <div className="pride-about-copy">
          <p className="pride-about-label">О компании</p>
          <h2 id="about-title">Мы — Pride</h2>
          <p>Производим губки для дома,<br />профессиональной уборки с 1997 года.<br />Наше кредо — контроль качества на каждом этапе: от подбора сырья до упаковки готовой продукции.</p>
          <dl className="pride-stats">
            {[["30", "лет на рынке"], ["80+", "партнёров"], ["100+", "товаров"], ["Своё", "производство"]].map(([value, label]) =>
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            )}
          </dl>
          <a className="pride-button pride-about-link" href="#contacts">О Компании</a>
        </div>
      </div>
    </section>

    <section className="pride-wrap pride-articles" aria-label="Статьи">
      <div className="pride-article-grid">
        {articles.map(({ title, description }) => <article key={title}>
          <h2>{title}</h2><p>{description}</p><span className="pride-button">Читать далее</span>
        </article>)}
      </div>
      <button type="button" className="pride-arrow" aria-label="Следующая статья"><Image src={assets + "imgFrame10.svg"} alt="" width={34} height={31} /></button>
    </section>

    <div className="pride-landing-bottom">
      <PrideContacts />

      <HomeMap />
    </div>
  </PrideSite>
}
