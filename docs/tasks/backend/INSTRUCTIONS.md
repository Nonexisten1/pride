# Backend implementation

Foundation specification: `../portal-design/backend-spec.md`; direction: `../portal-design/backend-design.md`; completed foundation plan: `EXECPLAN.md` here. Client-admission work continues in `../client-admission/INSTRUCTIONS.md`, `MEMORY.md` and `EXECPLAN.md`; read them before modifying current roles or customer access. Keep the server local; reservations and frontend remain outside these completed backend stages.

Use Medusa commerce modules and migrations, PostgreSQL and Dragonfly. Bun installs dependencies; Node executes every Medusa command. Verified versions: Node 24.22.3, Bun 1.4.4, Medusa 2.22.7, PostgreSQL 16.11, Dragonfly 1.40.0. Keep the genuine bun.lock and install with --frozen-lockfile. Do not enable dependency lifecycle scripts indiscriminately; current build works with the three blocked scripts left disabled.

Seed is explicit opt-in, forbidden in production, draft-only and sequentially repeatable; do not overwrite existing developer changes or invent stock/reservations. Infra ports and app bind to loopback. Keep secrets out of committed artifacts.

Browser sessions need separate acceptance from bearer-token login. Local compiled preview requires LOCAL_HTTP=true to set secure:false and sameSite:lax cookies through projectConfig.cookieOptions. This opt-in rejects any non-loopback or non-HTTP CORS origin; absent/false keeps Medusa defaults. Never apply local cookie settings to a public HTTPS deployment. Smoke must cover cookie issuance, profile access without bearer token and logout invalidation.

Medusa exec forces server worker mode, so it cannot consume its own queued event. It does load the static subscriber: do not register it again in the emitter (verified duplicate-ID failure). The event check uses a normal server subscriber enabled by INFRA_PROBE_ENABLED=true outside production, a fixed subscriber ID and a UUID receipt in the system temp directory. Run the dev server first under the same local OS user. Disable probe and restart afterward. No product API is added for diagnostics.

No Git or graph/spec-framework markers exist. Do not create a graph or publish. Work natively in Windows PowerShell; the user explicitly does not want a WSL workflow. Docker Desktop, network installation and child processes work through approved sandbox escalation. The system Node remains 26; verified Node 24 is local in ignored .tools. Set PATH explicitly for verification commands. PostgreSQL host port is 15433 because another project owns 5433; Dragonfly host port is 6380. Never stop other projects' containers.

## Open questions

No blocking product questions for this foundation. Future portal questions stay in `../portal-design/INSTRUCTIONS.md`. Questionnaire, approval, invitation and role isolation are implemented in the client-admission stage; future ordering work needs its own scoped plan and must preserve the existing admission/security guards.
