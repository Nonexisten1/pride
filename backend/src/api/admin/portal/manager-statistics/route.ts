import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, ModulesSdkUtils } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { administrator, parse } from "../../../../lib/admission"

const calendarDate = z.iso.date().refine(date => !date.startsWith("0000-"))
const periodSchema = z.object({ from: calendarDate, to: calendarDate }).strict()
  .refine(({ from, to }) => from < to)

type StatisticsRow = {
  user_id: string
  confirmed_orders: string
  recorded_payments: string
  dispatched_orders: string
  paid_orders_with_proposals: string
  paid_orders_with_accepted_additions: string
  accepted_additions_kopecks: string
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  await administrator(req)
  const { from, to } = parse(periodSchema, req.query)
  const db = req.scope.resolve<ReturnType<typeof ModulesSdkUtils.createPgConnection>>(ContainerRegistrationKeys.PG_CONNECTION)

  // One database snapshot keeps the numerator and denominator consistent during payment updates.
  const { rows } = await db.raw<{ rows: StatisticsRow[] }>(`
    WITH period AS (
      SELECT ?::date::timestamp AT TIME ZONE 'Europe/Moscow' AS starts_at,
             ?::date::timestamp AT TIME ZONE 'Europe/Moscow' AS ends_at
    ), activity AS (
      SELECT action.user_id, action.kind, action.addition_kopecks
      FROM portal_order_request orders
      CROSS JOIN period
      CROSS JOIN LATERAL (VALUES
        (orders.confirmed_by, orders.confirmed_at, 'confirmation', NULL::numeric),
        (orders.paid_by, orders.paid_at, 'payment', NULL::numeric),
        (orders.shipped_by, orders.shipped_at, 'dispatch', NULL::numeric),
        (orders.proposal->>'author_id', orders.paid_at, 'proposal',
          CASE WHEN orders.proposal->>'status' = 'accepted'
            THEN (orders.proposal->>'total_kopecks')::numeric END)
      ) AS action(user_id, occurred_at, kind, addition_kopecks)
      WHERE orders.deleted_at IS NULL AND action.user_id IS NOT NULL
        AND action.occurred_at >= period.starts_at AND action.occurred_at < period.ends_at
    ), report_users AS (
      SELECT user_id FROM portal_staff_member WHERE role = 'manager' AND deleted_at IS NULL
      UNION
      SELECT user_id FROM activity
    )
    SELECT report_users.user_id,
           count(*) FILTER (WHERE kind = 'confirmation') AS confirmed_orders,
           count(*) FILTER (WHERE kind = 'payment') AS recorded_payments,
           count(*) FILTER (WHERE kind = 'dispatch') AS dispatched_orders,
           count(*) FILTER (WHERE kind = 'proposal') AS paid_orders_with_proposals,
           count(addition_kopecks) AS paid_orders_with_accepted_additions,
           coalesce(sum(addition_kopecks), 0)::text AS accepted_additions_kopecks
    FROM report_users LEFT JOIN activity USING (user_id)
    GROUP BY report_users.user_id
    ORDER BY report_users.user_id
  `, [from, to])

  res.setHeader("Cache-Control", "no-store")
  res.json({
    period: { from, to, timezone: "Europe/Moscow" },
    managers: rows.map(row => {
      const proposed = Number(row.paid_orders_with_proposals)
      const accepted = Number(row.paid_orders_with_accepted_additions)
      return {
        user_id: row.user_id,
        confirmed_orders: Number(row.confirmed_orders),
        recorded_payments: Number(row.recorded_payments),
        dispatched_orders: Number(row.dispatched_orders),
        paid_orders_with_proposals: proposed,
        paid_orders_with_accepted_additions: accepted,
        accepted_additions_kopecks: row.accepted_additions_kopecks,
        proposal_acceptance_rate: proposed ? accepted / proposed : null,
      }
    }),
  })
}
