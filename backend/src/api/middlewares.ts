import { authenticate, defineMiddlewares } from "@medusajs/framework/http"
import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { customerCompany, staffFor, forbidden } from "../lib/admission"
import { measurePortalRequest } from "../lib/portal-metrics"

async function staffGate(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  const path = req.originalUrl.split("?")[0].replace(/\/+$/, "").toLowerCase()
  if (req.method === "OPTIONS" || path === "/admin/feature-flags" || path === "/admin/invites/accept") return next()
  const staff = await staffFor(req)
  if (staff.role === "manager" && !["/admin/users/me", "/admin/modules"].includes(path) &&
    !(req.method === "GET" && ["/admin/portal/catalog", "/admin/portal/me"].includes(path)) &&
    !/^\/admin\/portal\/companies(?:\/[^/]+(?:\/(?:decision|invite|members|disable-member|chat(?:\/attachments)?))?)?$/.test(path) &&
    !/^\/admin\/portal\/orders(?:\/[^/]+(?:\/(?:confirm|pay|ship|documents-sent|messages|proposal))?)?$/.test(path)) throw forbidden()
  next()
}
async function customerGate(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  await customerCompany(req)
  const path = req.originalUrl.split("?")[0].replace(/\/+$/, "").toLowerCase()
  if (path.startsWith("/store/") && (req.method !== "GET" ||
    !/^\/store\/(products|product-categories|product-tags|product-types|collections|regions|currencies)(?:\/|$)/.test(path) && path !== "/store/customers/me")) {
    throw forbidden()
  }
  next()
}
const registrationDenied = () => { throw new MedusaError(MedusaError.Types.FORBIDDEN, "Registration requires an approved company invitation") }

export default defineMiddlewares({ routes: [
  { matcher: "/", middlewares: [measurePortalRequest] },
  { matcher: "/portal/*", bodyParser: { sizeLimit: "16kb" }, middlewares: [(_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next() }] },
  { matcher: "/admin/*", middlewares: [staffGate] },
  { matcher: "/admin/portal/*", middlewares: [(_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next() }] },
  { matcher: "/auth/*/*/register", method: ["POST"], middlewares: [registrationDenied] },
  { matcher: "/store/customers", method: ["POST"], middlewares: [registrationDenied] },
  { matcher: "/store/*", middlewares: [authenticate("customer", ["session", "bearer"]), customerGate] },
  { matcher: "/portal/me", middlewares: [authenticate("customer", ["session", "bearer"])] },
  { matcher: "/portal/catalog", middlewares: [authenticate("customer", ["session", "bearer"]), customerGate] },
  { matcher: "/portal/chat", middlewares: [authenticate("customer", ["session", "bearer"])] },
  { matcher: "/portal/chat/attachments", bodyParser: { sizeLimit: "1400kb" }, middlewares: [authenticate("customer", ["session", "bearer"])] },
  { matcher: "/admin/portal/companies/:id/chat/attachments", bodyParser: { sizeLimit: "1400kb" } },
  { matcher: "/portal/orders", middlewares: [authenticate("customer", ["session", "bearer"])] },
  { matcher: "/portal/orders/*", middlewares: [authenticate("customer", ["session", "bearer"])] },
] })
