import Image from "next/image"
import Link from "next/link"
import { prideAssets } from "./pride-site"

export function PrideContacts({ showMinimum = true }: { showMinimum?: boolean }) {
  return <section id="contacts" className="pride-contacts" aria-label="Контакты">
    <div className="pride-wrap pride-contacts-grid">
      <div className="pride-contact-lead">
        <h2>Есть вопросы?<br />Поможем в выборе товара,<br />расскажем об условиях сотрудничества</h2>
        <Link className="pride-button" href="/apply">Связаться с менеджером</Link>
        {showMinimum && <p>*Минимальная сумма заказа от 150 000 ₽</p>}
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
          <Image src={prideAssets + "social-whatsapp.svg"} alt="WhatsApp" width={33} height={33} />
          <Image src={prideAssets + "social-telegram.svg"} alt="Telegram" width={33} height={33} />
        </div>
      </div>
    </div>
  </section>
}
