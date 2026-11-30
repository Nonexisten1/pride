import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { recordProbe } from "../config/event-probe.cjs"

export default async function infrastructureProbe({ event }: SubscriberArgs<{ id: string }>) {
  await recordProbe(event.data.id)
}

export const config: SubscriberConfig = {
  event: process.env.INFRA_PROBE_ENABLED === "true" && process.env.NODE_ENV !== "production"
    ? ["pride.infrastructure.probe"]
    : [],
  context: { subscriberId: "pride-infrastructure-probe" },
}
