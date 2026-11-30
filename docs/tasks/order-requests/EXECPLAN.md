# Submit and confirm order requests

## Purpose / Big Picture

An admitted company submits catalog positions and sees an order request with original quantities and prices. Its current manager confirms it once. Administrators can see requests across companies.

## Progress

- [x] (2026-11-17) Read portal and admission decisions.
- [x] (2026-11-17) Implement request model and API, generate and apply the additive migration, and run the HTTP scenarios on the development server.
- [x] (2026-11-17) Pass typecheck, 17 autonomous tests and backend/admin build. Complete independent review.
- [x] Install the standalone build from the frozen lockfile and pass the admission/order and administrator smoke suites.

## Context and Orientation

Medusa 2.22.7 runs in native Windows PowerShell. Use Node 24 from .tools, existing Bun and local PostgreSQL/Dragonfly. The admission module owns company and staff access. No Git metadata exists.

## Plan of Work

Add an order-request model to the existing portal module. Store an immutable JSON snapshot of published variants, quantities and unconditional RUB prices. A company-scoped request key makes retries idempotent. A unique database index protects that key. Confirm under the same company lock used for manager reassignment. Record both the confirming user and timestamp. Keep the default Medusa Store checkout closed.

## Concrete Steps

Write the failing HTTP scenario in backend/tests/admission.integration.cjs. Add routes under /portal/orders and /admin/portal/orders. From backend, run Medusa db:generate admission, inspect the migration, run bun run db:migrate twice, run bun run test and bun run typecheck, and run bun run test:admission and bun run test:smoke against the new server. Run bun run build and verify the rebuilt server.

## Validation and Acceptance

Verify draft variants are rejected, prices cannot be submitted by clients, duplicate retries return the original request, managers cannot see others' requests, old managers lose access after reassignment, and confirmation records the current manager exactly once.

## Idempotence and Recovery

Apply an additive migration. Preserve the portal DB and Docker volumes. The request key and company lock handle retries without changing an existing snapshot.

## Decision Log

Use a portal order request with confirmed status rather than invoking Medusa checkout. Confirmation records the business decision without generating fulfillment or payment side effects. Use only unconditional RUB prices until portal pricing rules are agreed.

## Surprises & Discoveries

The standard Store API remains read-only. Docker Engine initially returned HTTP 500. After restart, both project services reached healthy state and the Medusa CLI applied the new migration. A second migration run completed successfully.

## Outcomes & Retrospective

The development server accepted approved customer requests using actual catalog prices. The HTTP regression exercised parallel submission and confirmation, changed-payload conflicts, draft rejection, manager isolation and historical attribution after reassignment. Existing administrator login and the draft demo catalog passed smoke verification.

The standalone build passed both HTTP suites at the original loopback address. The synthetic product now uses a fresh handle per run so repeated acceptance runs can share the local database.

## Artifacts and Notes

The contract is API.md and the architectural decision is ../../adr/0002-confirmed-order-requests.md. Integration fixtures are synthetic.

## Interfaces and Dependencies

Use Medusa Query, built-in models and PostgreSQL migrations. Reuse admission authentication and distributed locking. No additional package.
