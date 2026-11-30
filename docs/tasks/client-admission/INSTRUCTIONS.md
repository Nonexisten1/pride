# Client admission

Implement the next stage from ../portal-design/INSTRUCTIONS.md using existing Medusa2.22.7, PostgreSQL and Dragonfly. Native Windows PowerShell only. Node24 and Bun1.4.4; use existing lockfile and local services. Do not touch reservations, orders, chat or frontend.

A company applies; staff review; an invitation binds its email and manager; the client chooses a password. One customer account per company. Managers may access only assigned companies. An administrator may reassign. Catalog/prices must be protected from anonymous and unapproved customers; open registration must not bypass admission. Keep secrets out of task files.

Implementation contract is API.md. Architecture boundary is ../../adr/0001-company-admission-boundary.md. Current runtime uses explicit portal staff records. All public actor registration is disabled, including user registration. Provision staff through trusted CLI and assign a portal role. Managers cannot use unrestricted standard admin APIs. Approved Store access is read-only catalog/profile. Order requests use the dedicated API in ../order-requests/API.md. Middleware is wildcard-mounted, so permission path checks use originalUrl.

Migration and bootstrap are already applied to the local pride database. Compiled server is left running; 17 unit tests, typecheck, full build and both real HTTP suites passed. Test setup and HTTP acceptance create synthetic records; do not run them against production. Frontend screens are not part of this completed backend stage.

Questionnaire fields explicitly supplied by user: full name, contact phone, company/organization name, position, company location, convenient callback time (converted to Moscow time and constrained to this company's working hours), email. Do not require a tax ID. Store the actual callback instant and client timezone so the Moscow conversion is unambiguous.

## Open questions

Working hours confirmed by user: Monday through Friday, 08:00–17:00 Moscow time (Europe/Moscow). Callback input includes a dated time interval and IANA client timezone; convert instants to Moscow and reject intervals outside working hours. No unresolved product questions for this stage.
