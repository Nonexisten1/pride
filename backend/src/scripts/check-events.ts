import { randomUUID } from "node:crypto"
import type { ExecArgs, IEventBusModuleService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { waitForProbe } from "../config/event-probe.cjs"

export default async function checkEvents({ container }: ExecArgs) {
  const bus = container.resolve<IEventBusModuleService>(Modules.EVENT_BUS)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  if (process.env.INFRA_PROBE_ENABLED !== "true" || process.env.NODE_ENV === "production") {
    throw new Error("Event probe requires local development with INFRA_PROBE_ENABLED=true")
  }
  const id = randomUUID()
  const topic = "pride.infrastructure.probe"
  await Promise.all([
    bus.emit({ name: topic, data: { id } }),
    waitForProbe(id),
  ])
  logger.info("Dragonfly event delivery confirmed")
}
