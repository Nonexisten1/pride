# Work journal

- 2026-11-18: Started customer catalog read API to connect administrator-managed products to the existing order flow with shared RUB price rules.
- 2026-11-18: The HTTP acceptance test reached the new route on the previous server and got 404 instead of 401, confirming the missing endpoint.
- 2026-11-18: Added the read route and reused base RUB pricing in order snapshots. Type checking and 17 standalone tests passed.
- 2026-11-18: Customer catalog passed the build and both HTTP suites. Started staff catalog access so managers can select new lines for order proposals.
- 2026-11-18: The staff catalog test reproduced a 403 for the manager. Added a GET-only exception for the new route and reused the published catalog response.
- 2026-11-18: Review, type checking, 17 standalone tests and build passed. Medusa reached readiness after the initial health-check deadline. The follow-up health check and both HTTP suites passed, including a proposal sourced from the staff catalog.
