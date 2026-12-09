# Account Passwords Implementation Plan

> Execute inline with failing tests first. Run the required local PR runner on the clean PR commit.

**Goal:** Deliver issue #35 without extending account management to email changes.

**Architecture:** Medusa owns password hashes and reset tokens. A password-generation marker captured in its signed authentication context invalidates old authorizations when the password changes. Next.js supplies forms; the Medusa application enforces role and delivery policy.

**Spec:** [Approved password specification](../specs/2026-12-09-account-passwords-design.md).

- [x] Pin backend acceptance: role eligibility, incorrect current password, native one-time reset and revocation of bearer and cookie sessions, refresh rejection, and no public reset for admins.
- [x] Implement server routes, password-generation migration and shared auth guard. Confirm the native dashboard still issues a usable reset link.
- [x] Implement forms and server actions; exercise validation, callbacks and expired links without mail credentials.
- [x] Add fake SMTP test transport and give the staging deployment job a private delivery path for its environment secret. Keep live mail out of PRs and ordinary smoke.
- [ ] Review the change, commit, run the primary checkout runner on that exact clean commit, and open the PR only if it passes.
