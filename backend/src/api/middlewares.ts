import { authenticate, defineMiddlewares } from "@medusajs/framework/http"
import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { customerCompany, staffFor, forbidden, actor } from "../lib/admission"
import { denyPublicPasswordReset, guardPasswordRefresh, requireFreshAuth, requireFreshPassword, validatePasswordUpdate } from "../lib/password-auth"
import { checkPasswordSession } from "../lib/passwords"
import { measurePortalRequest } from "../lib/portal-metrics"

async function staffGate(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  const path = req.originalUrl.split("?")[0].replace(/\/+$/, "").toLowerCase()
  if (req.method === "OPTIONS" || path === "/admin/feature-flags" || path === "/admin/invites/accept") return next()
  await checkPasswordSession(req.scope, actor(req))
  const staff = await staffFor(req)
  if (staff.role === "manager" && !["/admin/users/me", "/admin/modules"].includes(path) &&
    path !== "/admin/portal/notifications" &&
    !(req.method === "POST" && path === "/admin/portal/password/change") &&
    !(req.method === "GET" && ["/admin/portal/catalog", "/admin/portal/me"].includes(path)) &&
    !/^\/admin\/portal\/applications(?:\/(?:lookup|pca_[a-z0-9]+(?:\/(?:decision|invite))?))?$/.test(path) &&
    !/^\/admin\/portal\/companies(?:\/[^/]+(?:\/(?:invite|members|disable-member|documents|chat(?:\/(?:attachments|read|copies))?))?)?$/.test(path) &&
    !/^\/admin\/portal\/orders(?:\/[^/]+(?:\/(?:confirm|pay|ship|documents-sent|messages|proposal))?)?$/.test(path)) throw forbidden()
  next()
}
async function customerGate(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  await checkPasswordSession(req.scope, actor(req))
  await customerCompany(req)
  const path = req.originalUrl.split("?")[0].replace(/\/+$/, "").toLowerCase()
  if (path.startsWith("/store/") && (req.method !== "GET" ||
    !/^\/store\/(products|product-categories|product-tags|product-types|collections|regions|currencies)(?:\/|$)/.test(path) && path !== "/store/customers/me")) {
    throw forbidden()
  }
  next()
}
const portalCustomer = [authenticate("customer", ["session", "bearer"]), requireFreshPassword]
const registrationDenied = () => { throw new MedusaError(MedusaError.Types.FORBIDDEN, "Registration requires an approved company invitation") }

export default defineMiddlewares({ routes: [
  { matcher: "/", middlewares: [measurePortalRequest] },
  { matcher: "/portal/*", bodyParser: { sizeLimit: "16kb" }, middlewares: [(_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next() }] },
  { matcher: "/admin/*", middlewares: [staffGate] },
  { matcher: "/admin/portal/*", middlewares: [(_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next() }] },
  { matcher: "/auth/*/*/reset-password", method: ["POST"], middlewares: [denyPublicPasswordReset] },
  { matcher: "/auth/*/*/update", method: ["POST"], middlewares: [validatePasswordUpdate] },
  { matcher: "/auth/token/refresh", method: ["POST"], middlewares: [guardPasswordRefresh] },
  { matcher: "/auth/session", method: ["POST"], middlewares: [requireFreshAuth] },
  { matcher: "/auth/mfa/*", middlewares: [requireFreshAuth] },
  { matcher: "/auth/verification/*", middlewares: [requireFreshAuth] },
  { matcher: "/auth/*/*/register", method: ["POST"], middlewares: [registrationDenied] },
  { matcher: "/store/customers", method: ["POST"], middlewares: [registrationDenied] },
  { matcher: "/store/*", middlewares: [authenticate("customer", ["session", "bearer"]), customerGate] },
  { matcher: "/portal/me", middlewares: portalCustomer },
  { matcher: "/portal/notifications", middlewares: portalCustomer },
  { matcher: "/portal/catalog", middlewares: [authenticate("customer", ["session", "bearer"]), customerGate] },
  { matcher: "/portal/password/change", method: ["POST"], middlewares: portalCustomer },
  { matcher: "/portal/documents", middlewares: portalCustomer },
  { matcher: "/admin/portal/companies/:id/documents", bodyParser: { sizeLimit: "21mb" } },
  { matcher: "/portal/chat", middlewares: portalCustomer },
  { matcher: "/portal/chat/read", middlewares: portalCustomer },
  { matcher: "/portal/chat/attachments", bodyParser: { sizeLimit: "68mb" }, middlewares: portalCustomer },
  { matcher: "/admin/portal/companies/:id/chat/attachments", bodyParser: { sizeLimit: "68mb" } },
  { matcher: "/portal/cart", middlewares: portalCustomer },
  { matcher: "/portal/favorites", middlewares: portalCustomer },
  { matcher: "/portal/orders", middlewares: portalCustomer },
  { matcher: "/portal/orders/*", middlewares: portalCustomer },
] })
