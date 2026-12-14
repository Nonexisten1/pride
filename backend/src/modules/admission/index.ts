import { observeMail } from "../../lib/mail-metrics"
import { portalDb } from "../../lib/portal-db"
import { observePrivateVolume } from "../../lib/private-files"
import type { LoaderOptions } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Module } from "@medusajs/framework/utils"
import { portalMetrics } from "../../lib/portal-metrics"
import { observePostgresPool, type PostgresPool } from "../../lib/postgres-pool-metrics"
import AdmissionService from "./service"

async function loadPoolMetrics({ container }: LoaderOptions) {
  if (!process.env.METRICS_TOKEN_FILE && process.env.LOCAL_METRICS_ENABLED !== "true") return
  if (process.env.PRIVATE_FILES_ROOT) observePrivateVolume(portalMetrics, process.env.PRIVATE_FILES_ROOT)
  const connection = container.resolve<{ client?: { pool?: PostgresPool } } | undefined>(
    ContainerRegistrationKeys.PG_CONNECTION, { allowUnregistered: true },
  )
  if (connection) observeMail(portalMetrics, portalDb(container))
  if (connection?.client?.pool) observePostgresPool(connection.client.pool, portalMetrics)
}

export const ADMISSION_MODULE = "admission"
export default Module(ADMISSION_MODULE, { service: AdmissionService, loaders: [loadPoolMetrics] })
