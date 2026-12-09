import { getAuthContextFromJwtToken, type AuthContext, type MedusaNextFunction, type MedusaRequest, type MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { actor, forbidden } from "./admission"
import { checkPasswordSession, resetPasswordBody, resetRecipient } from "./passwords"
import { passwordMailAudience } from "./password-mail"

function bearer(req: MedusaRequest, header = req.headers.authorization) {
  const { projectConfig: { http } } = req.scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
  if (!http.jwtSecret) return null
  return getAuthContextFromJwtToken(header, http.jwtSecret, ["bearer"], ["customer", "user"],
    http.jwtPublicKey, http.jwtVerifyOptions ?? http.jwtOptions) as (AuthContext & { entity_id?: string; aud?: string; purpose?: string }) | null
}

export async function requireFreshPassword(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  await checkPasswordSession(req.scope, actor(req))
  next()
}

export async function requireFreshAuth(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  await checkPasswordSession(req.scope, req.session?.auth_context)
  await checkPasswordSession(req.scope, bearer(req))
  next()
}

export const denyPublicPasswordReset = () => { throw forbidden() }

export async function guardPasswordRefresh(req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) {
  const context = req.session?.auth_context ?? bearer(req)
  await checkPasswordSession(req.scope, context)
  const json = res.json.bind(res)
  // Refresh must not adopt a newer password generation if a reset races this request.
  res.json = (body: { token?: string }) => {
    if (context?.auth_identity_id && body?.token) {
      const refreshed = bearer(req, `Bearer ${body.token}`)
      if (!refreshed || refreshed.app_metadata?.pride_password_generation !== context.app_metadata?.pride_password_generation) {
        return jsonUnauthorized(res, json)
      }
    }
    return json(body)
  }
  next()
}

function jsonUnauthorized(res: MedusaResponse, json: MedusaResponse["json"]) {
  res.status(401)
  return json({ message: "Please sign in again" })
}

export async function validatePasswordUpdate(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  resetPasswordBody(req.body)
  const token = bearer(req)
  if (token?.purpose === "reset" && token.aud === passwordMailAudience) {
    if (!token.entity_id || !await resetRecipient(req.scope, token.actor_type === "user" ? "user" : "customer", token.entity_id)) throw forbidden()
  }
  next()
}
