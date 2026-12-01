import Image from "next/image"
import Link from "next/link"
import localFont from "next/font/local"
import { ViewTransition, type ReactNode } from "react"
import { PrideCatalogLink } from "./pride-catalog-navigation"
import "./home.css"

const inter = localFont({ src: "../../public/pride-home/inter.ttf", weight: "100 900", variable: "--home-inter" })
const playfair = localFont({ src: "../../public/pride-home/playfair.ttf", weight: "400 900", variable: "--home-playfair" })
const ptSans = localFont({ src: "../../public/pride-home/pt-sans.ttf", variable: "--home-pt-sans" })
export const prideAssets = "/pride-home/"

export function PrideSite({ children, catalog = false }: { children: ReactNode; catalog?: boolean }) {
  const transitionClass = catalog ? "pride-catalog-slide" : "pride-landing-slide"
  const transition = { "pride-catalog-open": transitionClass, "pride-catalog-close": transitionClass, default: "none" }
  const LogoLink = catalog ? PrideCatalogLink : Link
  const page = <div className={`pride-home ${catalog ? "pride-catalog" : "pride-landing"} ${inter.variable} ${playfair.variable} ${ptSans.variable}`}>
    <header className="pride-top">
      <nav className="pride-wrap pride-nav" aria-label="Главное меню">
        <a className="pride-nav-contacts" href={catalog ? "/#contacts" : "#contacts"}>Контакты <Image src={prideAssets + "imgIcon.svg"} alt="" width={9} height={5} /></a>
        <LogoLink className="pride-nav-logo" href="/" aria-label="Pride — главная">
          <Image src={prideAssets + "imgVector2.svg"} alt="" width={62} height={53} />
        </LogoLink>
        <Link className="pride-account" href="/login">Личный кабинет <Image src={prideAssets + "imgGroup8.svg"} alt="" width={28} height={28} /></Link>
      </nav>
    </header>
    {children}
    {catalog ? <footer className="pride-footer">
      <div className="pride-wrap pride-footer-row"><p>Все права защищены</p><p>вКонтакте　 youtube　 rutube　 ЯДзен</p></div>
      <Image src={prideAssets + "imgPrideLogo014.png"} alt="Pride" width={150} height={127} />
      <p>Пользовательское соглашение</p>
    </footer> : <footer className="pride-footer">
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
    </footer>}
  </div>
  return <ViewTransition default="none" enter={transition} exit={transition}>{page}</ViewTransition>
}
