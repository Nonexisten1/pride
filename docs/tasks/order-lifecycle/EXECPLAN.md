# Track orders and their notifications

## Purpose / Big Picture

Customers can see when the assigned manager creates, marks paid and dispatches the order. Each action appears once in the order's chat history, with a separate manual notice when the manager emails documents.

## Progress

- [x] Read updated specification and prior order notes.
- [x] Implement transitions and history, extend the HTTP scenarios, and pass typecheck and independent review.
- [x] Apply and rerun migration, rebuild and run both standalone HTTP suites.

## Context and Orientation

Existing portal order records live in the Medusa admission module. Medusa Admin already controls products and prices. The order API stores immutable prices and authorizes by current company assignment. Native Windows uses Bun and Node 24. PostgreSQL and Dragonfly run via backend/compose.yaml.

## Plan of Work

Extend the existing order status column with paid and shipped and store each action's actor and timestamp. Under the existing company lock require the preceding status and preserve the first action on retries. Read chat messages by projecting recorded actions into stable system entries. Persist the manager's manual email notice separately on the same record. Expose order-scoped messages using existing read authorization. Clients see only orders for their approved company.

## Concrete Steps

Extend backend/tests/admission.integration.cjs, generate an additive admission migration using the Medusa CLI, inspect and run bun run db:migrate. Run bun run test, typecheck, build, test:admission and test:smoke from backend. Use test fixtures only in the local development database.

## Validation and Acceptance

Exercise old and new prices on separate requests, ordered manager actions, denial for other actors, replay and parallel updates, and exactly three automatic chat entries. Verify the manual email notice is separate and existing orders are readable.

## Idempotence and Recovery

Preserve submitted and confirmed rows. Transition and visible notification derive from the same committed row. A repeated action returns its original attribution and creates no additional message.

## Surprises & Discoveries

The current order identifier can serve as the order number. A historical confirmed row already contains the timestamp needed for its creation entry.

## Decision Log

Preserve confirmed as the wire status and show it as «Заказ создан». Use order-scoped chat history pending the general chat decision. No queue or duplicate chat persistence is required for status messages.

## Outcomes & Retrospective

The local migration ran twice. Typecheck, all 17 unit tests, both builds, frozen dependency installation and both HTTP suites passed. The end-to-end test covers catalog price changes, unchanged older snapshots, access after reassignment, out-of-sequence actions, concurrent payment confirmation and three status messages plus one manual document notice. The compiled server is running at 127.0.0.1:9000. General chat, attachments and delivery of actual documents were outside this stage.

## Artifacts and Notes

Update ../order-requests/API.md with routes and status values.

## Interfaces and Dependencies

Reuse AdmissionService, the Medusa order model and existing authentication and locking. No new dependencies.
