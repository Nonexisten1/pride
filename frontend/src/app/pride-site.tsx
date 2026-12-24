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
  const accountLabel = staff
    ? `Личный кабинет (${staff.role === "administrator" ? "Администратор" : "Менеджер"})`
    : "Личный кабинет"
  const transitionClass = catalog ? "pride-catalog-slide" : "pride-landing-slide"
  const transition = { "pride-catalog-open": transitionClass, "pride-catalog-close": transitionClass, default: "none" }
  const page = <div className={`pride-home ${catalog ? "pride-catalog" : "pride-landing"} ${prideFonts}`}>
    <PrideHeader catalog={catalog} externalContacts={catalog && !product}>
      <div className="pride-nav-account-links">
        {account && <Link className="pride-nav-cart pride-nav-glass" href="/cart" prefetch={false}>Корзина</Link>}
        <Link className="pride-account pride-nav-glass" href={staff ? "/staff" : account ? "/account" : "/login"} prefetch={false}>
          <span className="pride-account-text">
            <span>{accountLabel}</span>
            {account && <strong title={account.company.company_name}>{account.company.company_name}</strong>}
          </span>
          <Image src={prideAssets + "imgGroup8.svg"} alt="" width={28} height={28} />
        </Link>
      </div>
    </PrideHeader>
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

export function PrideHeader({ children, catalog = false, externalContacts = false }: {
  children: ReactNode
  catalog?: boolean
  externalContacts?: boolean
}) {
  const LogoLink = catalog ? PrideCatalogLink : Link
  return <header className="pride-top">
    <nav className="pride-wrap pride-nav" aria-label="Главное меню">
      <a className="pride-nav-contacts pride-nav-glass" href={externalContacts ? "/#contacts" : "#contacts"}>Контакты <Image src={prideAssets + "imgIcon.svg"} alt="" width={9} height={5} /></a>
      <LogoLink className="pride-nav-logo pride-nav-glass" href="/" aria-label="Pride — главная">
        <Image src={prideAssets + "imgVector2.svg"} alt="" width={62} height={53} />
      </LogoLink>
      {children}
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
