# Work journal

- 2026-11-18: Started administrator statistics using the stored order timestamps, actors and proposal snapshots.
- 2026-11-18: HTTP regression reached expected admin 404 for missing endpoint. Implemented one PostgreSQL aggregation with bound Moscow dates and explicit administrator guard. Initial typecheck passed.
- 2026-11-18: Typecheck and 17 autonomous tests passed. Independent review confirmed Q28 attribution, exact amounts, administrator authorization and half-open Moscow dates. Standalone build and HTTP verification underway.
- 2026-11-18: Standalone build and both HTTP suites passed. Verified per-actor deltas, rejected proposals in the denominator, exclusion of unpaid and out-of-period activity, and administrator-only access. Left compiled server running locally.
