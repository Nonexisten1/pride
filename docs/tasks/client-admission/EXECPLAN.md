# Add company admission and invitations

This living ExecPlan follows the external PLANS.md and uses the existing foundation in ../backend/EXECPLAN.md. Execute inline, test-first; no Git repository exists. Binding product rules are ../portal-design/INSTRUCTIONS.md plus questionnaire and working-hours answers recorded in INSTRUCTIONS.md here.

## Purpose / Big Picture

A prospective client submits a company questionnaire and callback window. An administrator assigns a manager; that manager approves or rejects the application, and after approval creates a single-use invitation bound to the original email. The client sets a password through that invitation. Only approved company customers can access Store APIs. Managers see only assigned applications and cannot use unrestricted standard administrative APIs.

## Progress

- [x] (2026-11-17) Read existing specifications, runtime notes and installed framework contracts.
- [x] (2026-11-17) Confirm questionnaire fields and Monday–Friday 08:00–17:00 Moscow working hours with user.
- [x] (2026-11-17) Implemented questionnaire/time/token validation with five new policy tests and generated/applied native Medusa migration.
- [x] (2026-11-17) Implemented explicit staff roles, management, one-time invitations, closed registration and approved-customer read-only catalog guards.
- [x] (2026-11-17) Verified real-service authorization, rejected/rotated/reassigned/replayed invitations, concurrent acceptance, closed default checkout; built and restarted standalone app and passed both HTTP suites there.
- [x] (2026-11-17) Independent security review completed; reproduced and fixed public actor-registration bypass and reran all affected checks; documented API and ADR.

## Context and Orientation

backend/ is Medusa 2.22.7 on Node24.22.3 and Bun1.4.4. PostgreSQL is dedicated pride on loopback15433; Dragonfly is loopback6380. No frontend, 1C or orders are part of this change. Existing admin login uses cookies; LOCAL_HTTP=true is restricted to loopback preview. The current compiled server may be stopped only by its recorded PID in .tools/server.pid, checking command ownership first. Preserve database volumes and unrelated Docker projects.

## Plan of Work

Create backend/src/modules/admission with a Company model containing the submitted questionnaire, status pending/approved/rejected, manager user ID, optional customer ID, decision actor and hashed invitation/expiry; email is unique. Create a Staff model mapping Medusa user IDs to administrator/manager. Generated Medusa migrations own these tables; do not add an ORM. A bootstrap CLI script assigns an explicit existing user as portal administrator; only administrators can assign staff roles. Unlisted authenticated staff may keep existing development admin UI access but receive no portal-management privilege. Managers are denied standard admin business APIs and can access only their own profile and scoped portal routes.

Public POST /portal/applications accepts full_name, phone, company_name, position, company_location, email, callback_from, callback_until and callback_timezone. These are bounded nonempty fields; email is normalized. Callback values carry dates and offsets; server converts them to Europe/Moscow, requires future instants, matching supplied client timezone, one Moscow business date, Monday–Friday and 08:00–17:00. GET /portal/callback-hours returns this schedule and timezone for the future UI. Neither public endpoint returns submitted personal data or internal IDs for discovery.

Admin portal endpoints list scoped applications with bounded pagination, assign/reassign a manager (administrator only), approve/reject assigned applications and issue/reissue an invitation after approval. Fixed-email invitation tokens are random256-bit values, stored only as SHA256 hashes, expire in72 hours and are returned once to authorized staff for manual communication. Reissue invalidates previous token. Public acceptance takes only token and password, never a replacement email. Use Medusa auth and createCustomerAccountWorkflow; serialize company mutations with Redis locking, preserve token until account linking succeeds, compensate newly created identities/customers on failure. Registration endpoints must not bypass admission; Store APIs require a linked approved customer. Do not store passwords, raw tokens or personal data in logs/task files.

Use one admission service for scoped state transitions and shared guards, no wrappers around standard workflows. Tests must cover the actual API with real PostgreSQL/Dragonfly, not mock authentication. Fixture staff and customer identities use unique synthetic emails. Tests verify manager isolation, administrator reassignment, bad/tampered/expired/rotated/replayed token rejection, fixed email, duplicate submission, concurrent acceptance, rejected/unapproved catalog denial and ordinary browser session regression. Keep public-input and time arithmetic tests independent using Node's built-in runner.

## Concrete Steps

Use Node24 from .tools on PATH in native PowerShell and existing Bun. First add failing Node tests for validation/time policy, then implement the small standard-library helper. Register the module and Redis locking provider in backend/medusa-config.ts. Run the installed Medusa CLI db:generate admission, inspect generated SQL, then db:migrate against pride. Bootstrap portal administrator via the CLI script using the existing local admin email read without printing secrets.

Write the failing real HTTP admission integration test before adding handlers. Use Medusa authenticate and strict Zod schemas (already supplied by framework) at every boundary. Build, install the compiled directory from the copied frozen lockfile, copy ignored local settings and run only on loopback9000. Run node tests, typecheck, admission HTTP integration and the existing smoke. Repeat migration without changing data. Request an independent security review of the working tree against this plan; fix important findings and rerun affected checks.

## Validation and Acceptance

A future callback 10:00–11:00 in Asia/Novosibirsk is rejected if it maps outside Moscow08:00–17:00; a valid Moscow interval is accepted and returned to authorized staff with canonical dates. Anonymous requests cannot list companies or see prices. A manager cannot read or modify another manager's application, change roles or use standard admin customers/products APIs. Administrator reassignment immediately changes visibility. An invitation admits exactly its approved email once, despite concurrent acceptance; stale tokens fail and an accepted customer can authenticate and pass the Store gate. Existing administrator cookie login and demo catalog must continue working.

## Idempotence and Recovery

Use native migrations with uniqueness constraints. Every company mutation uses the same distributed company lock; do not rely on process-local locks. Never delete unrelated users/data or reset volumes. Test artifacts are explicitly synthetic. If acceptance fails partway, compensate only identities/customers created by that attempt and leave the invitation retryable; do not delete a pre-existing identity. If the database is unavailable during compensation itself, administrator reconciliation of the new orphan account may be required before retry. This failure path is documented and not claimed as chaos-tested. Keep the working compiled server at the end unless a defect makes it unsafe.

## Surprises & Discoveries

Installed exec loads static subscribers even though its worker mode is server. Existing framework authentication runs before custom route middleware. Both facts are already verified and must not be re-assumed differently. Medusa emailpass registration can reuse an unassociated identity with a matching password, so invitations must reject pre-existing identities rather than silently taking ownership.

## Decision Log

Use one Company admission record rather than separate application/company tables: there is one account per company, and these lifecycle states need no duplicate personal data. Staff is explicit rather than inferring portal access from arbitrary user metadata. Use Redis locking already shipped with Medusa to serialize cross-module acceptance. Callback windows include a date and timezone because daylight-saving conversions cannot safely be guessed from a bare clock time. The user's confirmed schedule is Monday–Friday08:00–17:00 Moscow.

All public actor-registration routes are closed in this stage, including user registration: emailpass identities are shared across actor types and an unauthenticated user signup could reserve a prospective client's email. Staff provisioning uses trusted CLI plus explicit portal role assignment. Standard checkout remains denied; only approved-customer catalog/profile GET routes are enabled until the documented manager-confirmed order process exists. The ADR records this boundary.

## Outcomes & Retrospective

This stage is complete for local backend development. Seventeen Node unit tests pass; typecheck and complete backend/admin build pass. Native migration was applied and repeated without data loss. The real HTTP admission suite passed on development and standalone compiled servers: public fields and duplicate handling, exact office hours, manager list/detail isolation, standard admin denial, decision/invite restrictions, rejected and rotated invitations, invalidation on reassignment, fixed email, replay/concurrent acceptance, approved-only catalog and default-checkout denial. The existing administrator cookie/session/logout and demo-price smoke also passed on the compiled server.

Independent review found shared emailpass identity squatting through public user registration; it was reproduced (HTTP200) and closed for all public actor types (HTTP403). Wildcard-mounted middleware required originalUrl rather than stripped req.path. A sales channel was required on the synthetic publishable key to exercise catalog admission rather than fail framework configuration. No new runtime dependency was added. Frozen standalone installation passed and the compiled server is running on loopback9000. UI screens, real-user deployment, failure/load testing, orders and 1C remain outside this stage.

## Artifacts and Notes

Source is backend/src/modules/admission, API routes under backend/src/api/portal and backend/src/api/admin/portal, guards in backend/src/api/middlewares.ts, CLI bootstrap under backend/src/scripts. Unit and real HTTP tests live under backend/tests. Raw credentials and invitation tokens remain only in test process memory or ignored local settings.

## Interfaces and Dependencies

Use model, MedusaService, Module, MedusaError and Modules from @medusajs/framework/utils; ExecArgs, module service types and locking types from framework/types; defineMiddlewares/authenticate/validateAndTransformBody from framework/http; Zod already available from framework/zod. createCustomerAccountWorkflow attaches the auth identity to the created customer. No new runtime package is needed.

Revision2026-11-17: Initial plan created from current docs and user-confirmed questionnaire/schedule before source implementation.

Revision2026-11-17: Completed implementation and real-service acceptance, incorporated security-review fixes, preserved the existing login regression and documented current backend-only scope and recovery limits.
