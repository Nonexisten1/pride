import { HeaderMenu } from "./header-menu"
import { logout } from "./actions"
import Image from "next/image"
import Link from "next/link"
import localFont from "next/font/local"
import { ViewTransition, type ReactNode } from "react"
import { portal, PortalError, portalUnavailable, session, type CustomerAccount } from "../lib/portal"
import { PrideCatalogLink } from "./pride-catalog-navigation"
import "./home.css"

const inter = localFont({ src: "../../public/pride-home/inter.ttf", weight: "100 900", variable: "--home-inter" })
const playfair = localFont({ src: "../../public/pride-home/playfair.ttf", weight: "400 900", variable: "--home-playfair" })
const ptSans = localFont({ src: "../../public/pride-home/pt-sans.ttf", variable: "--home-pt-sans" })
export const prideFonts = `${inter.variable} ${playfair.variable} ${ptSans.variable}`
export const prideAssets = "/pride-home/"

async function headerSession<T>(path: string, token: string | undefined) {
  if (!token) return null
  try {
    return await portal<T>(path, { token })
  } catch (error) {
    if (portalUnavailable(error) || error instanceof PortalError && [401, 403].includes(error.status)) return null
    throw error
  }
}

export async function PrideSite({ children, catalog = false, product = false }: {
  children: ReactNode
  catalog?: boolean
  product?: boolean
}) {
  const [staffToken, customerToken] = await Promise.all([session("user"), session("customer")])
  const staff = await headerSession<{ role: "administrator" | "manager" }>("/admin/portal/me", staffToken)
  const account = staff ? null : await headerSession<CustomerAccount>("/portal/me", customerToken)
  const transitionClass = catalog ? "pride-catalog-slide" : "pride-landing-slide"
  const transition = { "pride-catalog-open": transitionClass, "pride-catalog-close": transitionClass, default: "none" }
  const page = <div className={`pride-home ${catalog ? "pride-catalog" : "pride-landing"} ${prideFonts}`}>
    <PrideHeader catalog={catalog} role={staff ? "user" : account ? "customer" : undefined} />
    {children}
    {product ? <footer className="pride-footer pride-product-footer">
      <Image src={prideAssets + "imgPrideLogo014.png"} alt="Pride" width={150} height={127} />
      <p>Политика конфиденциальности и пользовательское соглашение</p>
    </footer> : catalog ? <footer className="pride-footer">
      <div className="pride-wrap pride-footer-row"><p>Все права защищены</p><p>вКонтакте　 youtube　 rutube　 ЯДзен</p></div>
      <Image src={prideAssets + "imgPrideLogo014.png"} alt="Pride" width={150} height={127} />
      <p>Пользовательское соглашение</p>
    </footer> : <PrideFooter />}
  </div>
  return <ViewTransition default="none" enter={transition} exit={transition}>{page}</ViewTransition>
}

export function PrideHeader({ catalog = false, role }: { catalog?: boolean; role?: "user" | "customer" }) {
  const LogoLink = catalog ? PrideCatalogLink : Link
  const profile = <Image src={prideAssets + "profile.svg"} alt="" width={28} height={28} />
  const socials = [["ВКонтакте", process.env.PRIDE_VK_URL], ["Telegram", process.env.PRIDE_TELEGRAM_URL],
    ["WhatsApp", process.env.PRIDE_WHATSAPP_URL]]
  return <header className="pride-top">
    <nav className="pride-wrap pride-nav" aria-label="Главное меню">
      <HeaderMenu className="header-contacts" label="Контакты" trigger="Контакты">
        <p>Телефон для связи</p>
        <a href="tel:+78412496133">8(8412)49-61-33</a>
        <a href="tel:+78412496403">8(8412)49-64-03</a>
        <p>Почта для связи</p>
        <a href="mailto:pride.zakaz@gmail.com">pride.zakaz@gmail.com</a>
        <a href="mailto:pnz.pride@gmail.com">pnz.pride@gmail.com</a>
        {socials.some(([, url]) => url) && <p>Social Media</p>}
        {socials.map(([name, url]) => url?.startsWith("https://") && <a key={name} href={url}>{name}</a>)}
      </HeaderMenu>
      <LogoLink className="pride-nav-logo" href="/" aria-label="Pride — главная">
        <Image src={prideAssets + "imgVector2.svg"} alt="" width={62} height={53} />
      </LogoLink>
      <div className="pride-nav-actions">
        {role === "customer" && <>
          <Link href="/chat" prefetch={false}><Image src={prideAssets + "mail.svg"} alt="Сообщения" width={27} height={28} /></Link>
          <Link href="/cart" prefetch={false}><Image src={prideAssets + "cart.svg"} alt="Корзина" width={24} height={24} /></Link>
        </>}
        {role ? <HeaderMenu className="header-profile" label="Профиль" trigger={profile}>
          <Link className="pride-account" href={role === "user" ? "/staff" : "/account"} prefetch={false}>Личный кабинет</Link>
          <form action={logout.bind(null, role)}><button type="submit">Выход</button></form>
        </HeaderMenu> : <Link className="pride-account" href="/login" prefetch={false}>{profile}<span className="sr-only">Личный кабинет</span></Link>}
      </div>
    </nav>
  </header>
}

export function PrideFooter() {
  return <footer className="pride-footer">
    <div className="pride-wrap pride-landing-footer">
      <p>Все права защищены</p>
      <Image className="pride-footer-logo" src={prideAssets + "imgPrideLogo014.png"} alt="Pride" width={150} height={127} />
      <div className="pride-footer-socials">
        {[["vk", "ВКонтакте"], ["youtube", "YouTube"], ["rutube", "Rutube"], ["zen", "Дзен"]].map(([name, label]) =>
          <Image key={name} src={prideAssets + `social-${name}.svg`} alt={label} width={40} height={40} />
        )}
      </div>
      <p className="pride-footer-policy">Политика конфиденциальности и пользовательское соглашение</p>
    </div>
  </footer>
}
