export type OrderLine = {
  thumbnail?: string | null
  variant_id: string
  product_title: string
  variant_title: string
  unit_amount_kopecks: number
  quantity: number
}

export const orderNumber = (number: number) => `№${String(number).padStart(7, "0")}`

export type Order = {
  order_number: number
  received_at: string | null
  id: string
  created_at: string
  company_id: string
  status: "submitted" | "confirmed" | "paid" | "shipped"
  documents_sent_at: string | null
  status_label: string
  items: OrderLine[]
  effective_items: OrderLine[]
  effective_total_kopecks: number
  proposal: {
    items: OrderLine[]
    total_kopecks: number
    status: "pending" | "accepted" | "rejected"
  } | null
}

export type OrderMessage = { id: string; text: string; created_at: string; author_email?: string }

export const minimumOrderKopecks = 15_000_000

const rubles = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" })
export const rub = (kopecks: number) => rubles.format(kopecks / 100)

const moscowDates = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Moscow",
})
export const moscowDate = (iso: string) => moscowDates.format(new Date(iso)) + " МСК"

