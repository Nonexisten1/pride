# Start the Medusa backend

This living ExecPlan follows `C:/Users/semvo/.codex/PLANS.md`. Execute inline using superpowers:executing-plans. The binding specification is `docs/tasks/portal-design/backend-spec.md`; the existing approved direction is in `backend-design.md` beside it.

## Purpose / Big Picture

Create the first backend foundation for the B2B portal. A developer will be able to start isolated PostgreSQL and Dragonfly services, run standard Medusa migrations, create a development administrator, seed a demonstration product, and inspect it through authenticated admin APIs. This is a local development foundation, not a customer-ready portal.

## Progress

- [x] (2026-11-17) Read all current project documents and check tooling and framework markers.
- [x] (2026-11-17) Resolve scope from the existing design: Medusa foundation only, without 1C or frontend.
- [x] (2026-11-17) Implement configuration, local infrastructure, seed, smoke checks and README.
- [x] (2026-11-17) Ten offline tests pass; independent review finding fixed and follow-up review approved.
- [x] (2026-11-17) Bun lockfile and frozen installation verified for source and compiled application; Node 24 typecheck, ten offline tests, full build, repeated migrations/seed, real events and dev/compiled HTTP acceptance passed, including preserved product ID after infrastructure restart.

## Surprises & Discoveries

There is no Git repository or existing application, so a worktree and baseline application tests do not apply. No Spec Kit, Graphify, OpenSpec or CodeGraph markers exist. Node 26.13.1 is available, Bun is absent, Docker has no running daemon, WSL returns E_ACCESSDENIED, and npm fetch fails with EACCES. Context7 also fails at transport; official Medusa documentation is available through web search. These facts limit verification, not the scope of files to prepare. Do not fabricate a lockfile or report unexecuted integration checks as passing.

Continuation on 2026-11-17: Bun 1.4.4 and Docker Desktop are now available through approved escalation. Official Node 24.22.3 was downloaded into ignored `.tools/` and verified against its published SHA256; system Node remains unchanged. PostgreSQL port 5433 belonged to an unrelated project, so this project's port is now 15433. A user-initiated Docker restart interrupted migration connectivity; restoring only pride services allowed migration to finish. The real event check exposed a duplicate subscriber: exec already loads static subscribers despite not running a worker. Removing manual subscription fixed the check; real delivery passed.

## Decision Log

- Decision: Follow the existing approved backend design rather than redesigning the portal. Rationale: the user explicitly requests implementation from the supplied documentation. Date: 2026-11-17.
- Decision: Use Medusa 2.22.7, PostgreSQL 16.11 and Dragonfly 1.40.0 as initial pinned candidates. Rationale: Medusa documentation identifies 2.22.7; Dragonfly has an official 1.40.0 release; PostgreSQL 16 is a stable supported major. Compatibility remains unverified until dependencies and services can run. Date: 2026-11-17.
- Decision: Keep Medusa execution explicitly on Node through its CLI JavaScript entry point. Use Bun only for installation and script orchestration. Rationale: preserve the documented runtime contract. Date: 2026-11-17.
- Decision: Use real-service smoke checks as the documented acceptance boundary, without waiting for tracker publication. Rationale: the present implementation request authorizes necessary reversible local checks. Date: 2026-11-17.
- Decision: Use Bun 1.4.4 and local Node 24.22.3 for verification. Rationale: use the installed package manager and supported LTS runtime without replacing system tools. Date: 2026-11-17.
- Decision: Publish PostgreSQL on 15433 and leave Dragonfly on 6380. Rationale: avoid another project's occupied 5433 and preserve isolation. Date: 2026-11-17.
- Decision: Remove CLI-side manual event subscription. Rationale: the installed framework loads the static subscriber before invoking the script; duplicate registration failed the real test. Date: 2026-11-17.
- Decision: Gate local HTTP session cookies behind LOCAL_HTTP=true, restricted to loopback HTTP CORS origins. Rationale: compiled production preview otherwise refuses to issue cookies on HTTP, causing a valid login to return to the login form; absent/false preserves Medusa HTTPS defaults. Date: 2026-11-17.

## Outcomes & Retrospective

The foundation's acceptance is complete on native Windows PowerShell. Bun 1.4.4 installed Medusa 2.22.7 from a genuine lockfile; frozen installation also passed inside the compiled application. Node 24.22.3 passed all ten offline tests, TypeScript checking and the backend/admin build. Real PostgreSQL 16.11 and Dragonfly 1.40.0 passed healthchecks; migrations and demo seeding ran twice. Authenticated HTTP checks passed for dev and compiled servers, including anonymous admin rejection and the expected demo price. The compiled server preserved the original product ID and admin credentials after infrastructure restart. The real event probe passed after removing redundant subscription, and independent review approved the correction.

The compiled application is left running at `http://127.0.0.1:9000/app`, with diagnostics disabled. Private local credentials are in ignored `backend/.env`; no secrets are recorded here. This milestone does not implement client admission, manager authorization or 1C and must not be exposed to real users. There is no Git repository, so no commit, push or graph refresh was performed.

## Context and Orientation

The only existing project artifacts are documentation under `docs/tasks/portal-design/`. The first implementation lives in `backend/`. Medusa supplies commerce modules, authentication, migrations and the admin UI; no new ORM or product-facing endpoint is needed. Dragonfly is a Redis-compatible queue and session service. PostgreSQL stores the application data. Only the development administrator may use this foundation until customer admission and manager authorization are implemented.

## Plan of Work

First write `backend/tests/environment.test.cjs` to demonstrate missing and malformed configuration rejection; run it before implementing `backend/src/config/environment.cjs`. Use the standard Node test runner, requiring no downloaded libraries. Add `backend/medusa-config.ts`, `backend/package.json` and `backend/tsconfig.json` using the official Medusa APIs. Add `backend/compose.yaml` and a sanitized `.env.example`, binding infrastructure ports to loopback and preserving named volumes.

Then implement `backend/src/scripts/seed.ts` using Medusa's product creation workflow and a stable product handle. Repeated runs must leave one product without overwriting developer changes. Guard seeding against production and require explicit demo opt-in. Add `backend/src/subscribers/infrastructure-probe.ts`, enabled only through `INFRA_PROBE_ENABLED=true` outside production. It receives a fixed diagnostic event and writes a UUID receipt in the local temporary directory using `backend/src/config/event-probe.cjs`. The CLI emitter relies on the loaded static subscriber, publishes the UUID and waits up to 15 seconds for the receipt, then removes it. CLI and server must share the same machine/user. Add an HTTP smoke test for health, unauthenticated admin denial, admin login, and the demo product and price. Keep probes out of the product API.

Finally add a root `README.md` with exact startup, migration, administrator, seed, test, build and compiled-start commands. Review the working files independently and run every check possible here. Record remaining environment blockers and actual evidence in this plan and the task journal.

## Concrete Steps

From the repository root, run `node --test backend/tests/*.test.cjs`. Environment tests were observed failing with missing validation and probe tests failed with missing receipt behavior; after implementation all ten offline tests pass. From `backend/`, copy `.env.example` to `.env`, generate secrets, run `docker compose --env-file .env up -d --wait`, `bun install`, `bun run db:migrate` twice, and create an administrator using `bun run admin:create -e <development-email> -p <local-password>`. Exact password and secret values never belong in documentation or journals.

With `SEED_DEMO=true`, run `bun run seed` twice, then disable seed. Enable `INFRA_PROBE_ENABLED=true`, start `bun run dev`, and run `bun run check:events` in another terminal. Disable the probe and restart the server afterward. Set local smoke credentials in environment and run `bun run test:smoke`. Stop the server, run `docker compose --env-file .env restart`, wait for health and rerun smoke after restarting the server; product ID and credentials must remain valid. Run `bun run typecheck`, `bun run build`, install dependencies in `.medusa/server` as described in README and start the compiled server. Run the same smoke test against that server. Once `bun.lock` exists, repeat installation with `bun install --frozen-lockfile`.

## Validation and Acceptance

Missing required variables, placeholder secrets, invalid URLs and invalid CORS origins must fail without exposing secret values. Offline tests exercise these cases. The real-service checks require HTTP 200 at `/health`, HTTP 401 from anonymous `/admin/products`, successful standard email/password admin login, and exactly one demo product with the expected variant price after two seed runs. The event probe must observe its unique message through the configured Redis event bus. Repeat migration and ordinary service restart must preserve data. A successful typecheck and build plus smoke test against the compiled server prove more than development startup.

## Idempotence and Recovery

Use only the dedicated `pride` database and Compose project. Migrations are Medusa's standard additive mechanism; do not introduce custom schema files. Sequential seed reruns query the stable handle before creation. Use `docker compose stop` or `down` to preserve volumes; `down -v` deletes local data and is not part of routine checks. Do not run acceptance against a shared database. Retry installation after network access is restored; generate a genuine Bun lock rather than manually editing one.

## Artifacts and Notes

Observed preflight: Node `v26.13.1`; npm fetch `EACCES`; Docker daemon unavailable; Bun not found; WSL `E_ACCESSDENIED`. Git operations and Graphify refresh are inapplicable because no Git repository or push exists.

## Interfaces and Dependencies

`readEnvironment(env)` returns validated `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `COOKIE_SECRET`, `STORE_CORS`, `ADMIN_CORS` and `AUTH_CORS` values. `medusa-config.ts` consumes this object and registers the Redis event bus and workflow engine explicitly. `seed.ts` exports Medusa's standard default async function accepting `ExecArgs`. `check-events.ts` uses that same script interface. Direct Medusa dependencies share one exact version; avoid dependencies for configuration validation, tests and HTTP checks because Node supplies those tools.

Revision 2026-11-17: Initial execution plan created after reading the existing design and observing environment restrictions.

Revision 2026-11-17: Independent review verified that Medusa exec forces server mode and cannot consume events itself. Replaced the original in-process subscriber with an opt-in normal-server subscriber and local receipt; no product endpoint or new dependency added. Added tests for correlation, cleanup and path traversal. Real-service acceptance remains unexecuted.

Revision 2026-11-17: Added delayed-receipt coverage, bringing offline tests to ten passing cases; follow-up review approved the event fix and confirmed shared worker default and empty subscription handling. Full foundation acceptance remains pending real infrastructure.

Revision 2026-11-17: Continued after tooling became available, corrected port conflict and telemetry flag, removed experimentally disproven manual subscription, and completed all real-service acceptance checks. Current outcomes supersede initial environment limitations and initial review assumptions; journal retains the history.

Revision 2026-11-17: Browser login report exposed a gap in bearer-only acceptance. Added session-cookie/profile/logout regression checks and two local-cookie-policy tests, verified the initial failure, implemented explicit loopback-only HTTP preview mode, and rebuilt the app. The standalone suite now has twelve tests. Browser UI automation is unavailable; HTTP session acceptance is the available reproduction boundary.
