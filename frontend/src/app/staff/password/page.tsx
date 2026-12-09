import { redirect } from "next/navigation"
import { session } from "../../../lib/portal"
import { ChangePasswordForm } from "../../password-forms"

export default async function Password() {
  if (!await session("user")) redirect("/staff/login")
  return <section className="max-w-lg"><h1>Смена пароля</h1><ChangePasswordForm role="user" /></section>
}
