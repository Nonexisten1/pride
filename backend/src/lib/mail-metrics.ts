import { Gauge, type Registry } from "prom-client"
import type { portalDb } from "./portal-db"

export function observeMail(registry: Registry, db: ReturnType<typeof portalDb>) {
  const name = "portal_mail_messages"
  if (registry.getSingleMetric(name)) return
  registry.registerMetric(new Gauge({ name: "portal_mail_oldest_seconds", help: "Age of oldest queued message", registers: [],
    async collect() {
      const { rows } = await db.raw(`select coalesce(extract(epoch from now()-min(created_at))::int,0) oldest
        from portal_invitation_outbox where status in ('pending','retrying')`)
      this.set(rows[0].oldest)
    },
  }))
  registry.registerMetric(new Gauge({ name: "portal_mail_worker_active", help: "Approved worker heartbeat within one minute", registers: [],
    async collect() {
      const { rows } = await db.raw(`select count(*)::int worker from portal_mail_control where not paused
        and approved_table=tableoid and heartbeat > now()-interval '1 minute'`)
      this.set(rows[0].worker)
    },
  }))
  registry.registerMetric(new Gauge({
    name, help: "Outstanding mail by state and SMTP acceptances over the last day", labelNames: ["status"], registers: [],
    async collect() {
      const { rows: [counts] } = await db.raw(`select
        count(*) filter(where status='pending')::int pending,
        count(*) filter(where status='processing')::int processing,
        count(*) filter(where status='retrying')::int retrying,
        count(*) filter(where status='failed')::int failed,
        count(*) filter(where status='unknown')::int unknown,
        (select count(*)::int from portal_mail_log where status='sent' and changed_at >= now()-interval '1 day') sent from portal_invitation_outbox`)
      for (const status of ["pending", "processing", "retrying", "failed", "unknown", "sent"]) this.set({ status }, counts[status])
    },
  }))
}
