# Let customers accept manager additions

## Purpose / Big Picture

The assigned manager proposes extra quantities or new products. The customer decides before order confirmation. Staff can later distinguish original submission, agreed additions and whoever recorded payment.

## Progress

- [x] Read relevant portal rules and lifecycle code.
- [x] Add HTTP acceptance, model, routes and migration. Typecheck and independent review passed.
- [x] Apply and rerun migration, verify compiled server with both HTTP scenarios and document API.

## Context and Orientation

Orders use the admission module and the same company lock as reassignment. Existing order API preserves original items and price snapshots. Medusa controls catalog prices. The local runtime uses Node 24 and Bun on Windows with Docker Desktop.

## Plan of Work

Store one proposal on the existing order. Its item snapshots and author are immutable, its decision transitions once from pending to accepted or rejected. Reuse server catalog pricing for new lines and original prices for extra units. Keep original items and total in the API and expose effective ones separately. Block confirmation while a proposal is pending. Return the accepted addition and keep original author and payment actor distinct after payment. Use current ownership for each operation under the company lock.

## Concrete Steps

Extend the HTTP admission/order test first. Add routes to create and decide the proposal and generate an additive admission migration. From backend run db:migrate, test, typecheck, build, test:admission, and test:smoke. Use a local synthetic fixture.

## Validation and Acceptance

Check rejection and acceptance, invalid prices and quantities, foreign manager denial, competing decisions, unchanged original price and amount, correct effective totals and correct actor attribution after reassignment and payment.

## Idempotence and Recovery

Existing orders have a null proposal and behave as before. Repeated identical proposals and decisions reuse their initial timestamps. A different decision after completion returns conflict.

## Surprises & Discoveries

The original submission and accepted additions are independently readable. A shared company lock makes competing decisions produce one successful choice and one conflict. The compiled HTTP test confirms this on PostgreSQL and Dragonfly.

## Decision Log

One proposal per order keeps this stage within the agreed single-proposal scope. Preserve original order snapshots and compute effective totals from accepted additions.

## Outcomes & Retrospective

Typecheck, 17 unit tests, both builds, frozen install and both HTTP suites passed. The migration preserves existing orders. The compiled server is running at 127.0.0.1:9000. Aggregate statistics remain a separate stage.

## Artifacts and Notes

API contract lives in ../order-requests/API.md.

## Interfaces and Dependencies

Use existing Medusa Query, existing AdmissionService and Node tests. No new packages.
