# Customer catalog API

This plan follows the local Codex ExecPlan guide. Keep Progress, Surprises & Discoveries, Decision Log, and Outcomes & Retrospective current.

## Purpose

An approved customer can list published products and choose a priced variant to put in an order request. The user can verify the catalog and order snapshot agree on price when the administrator publishes a product and later updates its price.

## Progress

- [x] Confirm scope against `../portal-design/backend-spec.md` and the existing order and admission code.
- [x] Add an HTTP acceptance case and observe the missing endpoint.
- [x] Implement the read endpoint using the existing catalog data and price rule.
- [x] Run type checking, build, unit tests and HTTP acceptance, then document the endpoint.
- [x] Verify that a manager can select an item from the published catalog and propose it using the existing order API.

## Context and Orientation

In `backend`, `src/lib/order-requests.ts` resolves published variants and saves immutable prices. `src/api/middlewares.ts` gates portal and native Medusa routes. `tests/admission.integration.cjs` already creates a priced product and edits its price before starting a new order.

## Plan of Work

Extend this existing HTTP scenario to cover access denial, published products, pagination and the price change. Extract the shared price check, query the published products with Medusa, and return the client catalog through `GET /portal/catalog`.

## Concrete Steps

Run `bun run test:admission` against the previous local server; expect a failure for the missing endpoint. Implement the endpoint and run `bun run typecheck`, `bun run test`, and `bun run build`. Against the resulting local server, run `bun run test:admission` and `bun run test:smoke`.

## Validation and Acceptance

Anonymous and unapproved users cannot read the catalog. The priced product created by the administrator appears, the draft stays hidden, and pagination is deterministic for an unchanged catalog. The new catalog price is used in subsequent orders while the original order remains unchanged.

## Idempotence and Recovery

The route is read-only. No migration or data repair is needed.

## Surprises & Discoveries

The native store route is scoped to a publishable API key and sales channel. The portal uses its own approved-customer login and already accepts published variants for orders.

## Decision Log

Use a portal read endpoint backed by Medusa instead of requiring a new configuration for store sales channels. Reuse the order price rule and expose a null price when a published variant cannot be ordered.

## Outcomes & Retrospective

The customer route passed type checking, 17 standalone tests, the production build and both HTTP suites, including catalog access, pagination, price changes and immutable order snapshots.

The staff route passed the same checks on a fresh build. The HTTP suite confirmed manager and administrator access, customer and anonymous denial, catalog parity and use of a catalog variant in an order proposal. The local startup check timed out before Medusa became ready. Retesting after readiness returned HTTP 200 and both suites passed.

## Interfaces and Dependencies

`GET /portal/catalog` uses Medusa Graph and approval middleware. `GET /admin/portal/catalog` reuses the response behind Medusa admin authentication and the portal staff gate. No package changes.
