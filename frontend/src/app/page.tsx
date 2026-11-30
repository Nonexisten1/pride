import Image from "next/image"
import Link from "next/link"
import { PrideSite, prideAssets as assets } from "./pride-site"

const mapAddress = encodeURIComponent("Пенза, улица Гагарина, 11, литера Э")

const categories = [
  { name: "Хозяйственные", image: "img.png", description: "Экологически безопасное,\nнанотехнологичное сырьё.\nЭргономичная упаковка.", href: "/products" },
  { name: "Для тела и бани", image: "img1.png", description: "Многообразие форм, богатая\nцветовая палитра, с массажным\nслоем и для бережного ухода\nза любым типом кожи." },
  { name: "Салфетки и тряпки", image: "img2.png", description: "Из вискозы, микрофибры,\nцеллюлозы, бамбукового волокна.\nДля влажной и сухой уборки." },
  { name: "Автомобильные", image: "img3.png", description: "Бережный и эффективный\nуход за автомобилем." },
]

const lines = [
  { name: "Pride Professional", description: "Разработана с учётом высоких требований специалистов к качеству, эффективности и комфорту в работе. Надёжные материалы и продуманные характеристики обеспечивают удобство использования и безупречный результат." },
  { name: "Pride Spa", description: "Идеальное сочетание бережного ухода, комфорта и приятных ощущений. Превратите ежедневные водные процедуры в настоящий ритуал расслабления и заботы о себе." },
  { name: "All In", description: "Линейка для тех, кто любит стиль в мелочах. Большие упаковки с эстетичным дизайном, практичным наполнением и высоким качеством исполнения." },
]

const articles = [
  { title: "Защита ваших\nтруб от засоров", description: "фильтры для раковин - это незаменимый помощник на кухне и в ванной! Они не только удобно устанавливаются и легко очищаются, но и ..." },
  { title: "Сияние\nHome SPA", description: "Home SPA  Подарите себе мгновения роскоши с губкой для тела ‘Сияние’. Эта крупнопористая губка идеально подходит для мягкого и деликатного ..." },
  { title: "SANNUS\nPER AQUA", description: "Вы знаете что такое СПА? СПА – это международное понятие, означающее оздоровливающие и омолаживающие водные процедуры..." },
]

export default function Home() {
  return <PrideSite>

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
            ? <Link className="pride-category" key={name} href={href}>{contents}</Link>
            : <article className="pride-category" key={name}>{contents}</article>
        })}
      </div>
    </section>

    <div className="pride-motto"><div className="pride-wrap"><p>Создаем чистоту</p></div></div>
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

    <section className="pride-wrap pride-lines" aria-labelledby="lines-title">
      <h2 id="lines-title">Наши профессиональные линейки продуктов</h2>
      <div className="pride-lines-grid">
        <div className="pride-line-list">
          {lines.map(({ name, description }) => <details className="pride-line" name="pride-line" key={name}>
            <summary>{name}</summary>
            <p>{description}</p>
          </details>)}
        </div>
        <div className="pride-line-image">
          <Image src={assets + "imgRectangle32.png"} alt="" fill sizes="(max-width: 720px) 100vw, 795px" />
          {lines.map(({ name }, index) => <Image key={name} className="pride-line-variant" src={assets + `line-${index}.png`} alt="" fill sizes="(max-width: 720px) 100vw, 795px" />)}
        </div>
      </div>
    </section>

    <section id="contacts" className="pride-contacts" aria-label="Контакты">
      <div className="pride-wrap pride-contacts-grid">
        <div className="pride-contact-lead">
          <h2>Есть вопросы?<br />Поможем в выборе товара,<br />расскажем об условиях сотрудничества</h2>
          <Link className="pride-button" href="/apply">Связаться с менеджером</Link>
          <p>*Минимальная сумма заказа от 150 000 ₽</p>
        </div>
        <dl className="pride-contact-list">
          <dt>Режим нашей работы:</dt><dd>Пн -Пт 8:00-17:00</dd>
          <dt>Телефоны для связи:</dt><dd><a href="tel:+78412496133">8(8412)49-61-33</a><br /><a href="tel:+78412496403">8(8412)49-64-03</a></dd>
        </dl>
        <div className="pride-contact-email">
          <dl className="pride-contact-list">
            <dt>Почта для связи:</dt><dd><a href="mailto:pride.zakaz@gmail.com">pride.zakaz@gmail.com</a><br /><a href="mailto:pnz.pride@gmail.com">pnz.pride@gmail.com</a></dd>
          </dl>
          <div className="pride-social-icons">
            <Image src={assets + "imgIconBootstrapOutlineLogosWhatsapp.svg"} alt="WhatsApp" width={27} height={27} />
            <Image src={assets + "imgIconBootstrapOutlineLogosTelegram.svg"} alt="Telegram" width={27} height={27} />
            <span className="pride-vk"><Image src={assets + "imgVector1.svg"} alt="ВКонтакте" width={22} height={27} /><Image src={assets + "imgVector.svg"} alt="" width={20} height={27} /></span>
          </div>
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

    <div className="pride-wrap pride-map">
      <iframe
        title="Яндекс Карты — Пенза, улица Гагарина, 11, литера Э"
        src={`https://yandex.ru/map-widget/v1/?mode=search&text=${mapAddress}&z=16`}
        loading="lazy"
        allowFullScreen
      />
    </div>
  </PrideSite>
}
