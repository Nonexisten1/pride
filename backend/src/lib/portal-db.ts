import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, ModulesSdkUtils } from "@medusajs/framework/utils"

export const portalDb = (scope: MedusaContainer) =>
  scope.resolve<ReturnType<typeof ModulesSdkUtils.createPgConnection>>(ContainerRegistrationKeys.PG_CONNECTION)
