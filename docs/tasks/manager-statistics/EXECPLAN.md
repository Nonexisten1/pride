# Report manager results for a period

## Purpose / Big Picture

An administrator can query order actions, paid additions and proposal effectiveness for a Moscow calendar period. An order can credit separate people for the proposal, order confirmation, payment and dispatch.

## Progress

- [x] Read the current Q28 and order contracts.
- [x] Add the report and verify it against the compiled API.

## Context and Orientation

Existing Medusa stores the order lifecycle in portal_order_request. The proposal JSON contains author_id, status and an exact integer amount. Existing authorization verifies a portal administrator. Use the local Node 24, Bun, PostgreSQL and Dragonfly setup in README.md.

## Plan of Work

Add GET /admin/portal/manager-statistics with required from and to calendar dates. Validate both real dates, a positive range and use Moscow midnight with an exclusive upper bound. Collect counts for each action by its timestamp. Use paid_at for accepted proposal amounts and all proposed paid orders. Include current managers without activity and historical actors with activity. Exclude orders without the matching action or payment. Return null effectiveness for a zero denominator.

## Concrete Steps

Extend backend/tests/admission.integration.cjs to compare report deltas around synthetic orders with reassignment, one accepted and one rejected proposal. Assert manager and anonymous denial and out-of-period exclusion. Implement authorized query with bound dates. Run bun run test, bun run typecheck and bun run build. Start built server and run test:admission and test:smoke.

## Validation and Acceptance

An accepted paid addition counts for its proposal author, a rejected paid proposal increases only the denominator, and an unpaid proposal affects neither. Each status counts by its own actor. The report must not expose company or customer data.

## Idempotence and Recovery

The endpoint is read-only and needs no data migration. Existing stored histories remain authoritative.

## Surprises & Discoveries

Payment attribution and proposal attribution are independent in the existing order model.

## Decision Log

Use payment date as the proposal cohort date. Return total kopecks as a decimal string to avoid precision loss across orders. Use explicit numerator and denominator alongside the ratio.

## Outcomes & Retrospective

Typecheck, all 17 autonomous tests, backend/admin build, frozen install and both HTTP suites passed. The report excludes unpaid proposals, includes rejected paid proposals only in the denominator and preserves historical authorship after reassignment. The compiled local server is running on port 9000.

## Artifacts and Notes

Document the API in this directory and link it from README.md.

## Interfaces and Dependencies

Use the existing Medusa PostgreSQL connection and administrator guard. No new dependencies.
