# Work journal

- 2026-11-18: Identified new specification: portal-owned catalog, sequential manager-driven order statuses and chat notices. Scoped this milestone to the revised acceptance scenarios.
- 2026-11-18: Extended HTTP checks. Before implementation, pay on a submitted request returned 403 instead of the expected 409. Typecheck and independent review passed after implementing sequential actions and order-scoped chat entries. Generated and inspected a migration preserving existing statuses and rows.
- 2026-11-18: Applied the status migration to the local database and reran migrations successfully. All 17 existing unit tests passed. Standalone build and HTTP acceptance running.
- 2026-11-18: Standalone build, frozen install and both HTTP suites passed. Verified that price changes apply to new requests only, status retries preserve attribution, and the order history exposes three status notices and a separate manual document notice. Left compiled server running locally.
