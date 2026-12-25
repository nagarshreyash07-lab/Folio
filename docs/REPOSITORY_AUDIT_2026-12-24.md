# FOLIO repository audit — 24 December 2026

> Initial findings below describe the unmodified foundation archive. See the follow-on implementation update at the end and `docs/PROJECT_PROGRESS.md` for the current repository state.

## Executive assessment

**Status: early development scaffold; not safe for public launch or real customer data.**

The archive contains 67 ZIP entries and a small TypeScript monorepo foundation: Next.js 15 web app, NestJS 11 API, Prisma 6 schema, PostgreSQL/Redis/MinIO Compose services, and initial identity/security documentation. It is not yet a working digital publishing marketplace. The only user-facing web route is a static landing page; the API exposes health and a small authentication surface.

The README and progress notes correctly describe this as an early scaffold. No production-readiness claim is justified.

## Current implementation status

| Area | Repository evidence | Status |
|---|---|---|
| Web application | Single static landing page and global CSS | Starter only |
| API | NestJS bootstrap, health controller, auth controller | Partial foundation |
| Database | Prisma schema for users, profiles, roles, publications, files, licences, entitlements, sessions, tokens and audit logs | Initial schema only; no migrations |
| Authentication | Argon2id registration, one-time email verification, opaque DB-backed sessions, login/logout/me | Partial; email delivery and reset absent |
| Authorisation | Role decorator and guard | Partial; no role provisioning or permission model |
| Rate limiting | Redis atomic fixed-window guard on registration/login/verification | Implemented in source; runtime unverified |
| CSRF / headers | Origin check, Fetch Metadata check, Helmet, CORS | Baseline only; not security-tested |
| Storage | MinIO service and env placeholders | No bucket bootstrap, private policy enforcement, upload pipeline |
| Licensing | Notes and schema records/rights | No submission/review APIs or UI |
| Reader | Security requirements document only | Not implemented |
| Payments / royalties | No implementation | Not implemented |
| Exchange / transfers | No implementation | Not implemented; should remain disabled |
| Community / moderation | No implementation | Not implemented |
| Admin / analytics | No implementation | Not implemented |
| Tests / CI / deployment | No test suites, workflows, Dockerfiles or release runbooks in archive | Not implemented |

## Ten highest-priority weaknesses

1. **No migration history or verified clean-database setup.** `prisma/schema.prisma` exists, but the archive has no `prisma/migrations` directory. Schema validation and migration deployment are unverified.
2. **No dependency lockfile.** The root declares pnpm 10.6.0 but contains no `pnpm-lock.yaml`; reproducible installs are not established.
3. **Authentication is incomplete.** No password-reset flow, email provider, resend flow, MFA, session inventory or session revocation UI exists.
4. **Identity abuse controls need further work.** The initial limiter was only IP-keyed; first hardening adds a hashed email/account dimension for registration and login. CAPTCHA/risk controls, monitoring and load tests remain absent.
5. **No automated test coverage.** No unit, integration, end-to-end or security tests are present, so guards and auth flows have not been behaviorally verified.
6. **The Prisma model has integrity gaps.** Licence rights-holder/reviewer IDs were not relationally tied to `User`; entitlement rows did not prevent duplicate user/publication pairs. This increment adds those relations and a composite uniqueness constraint, but the schema still needs a full domain review.
7. **No private ingestion pipeline.** MinIO is only provisioned as a local service; there is no bucket bootstrap/policy, quarantine, file signature validation, malware scanning, checksum pipeline or isolated conversion worker.
8. **No licence enforcement path.** The schema/docs describe rights, but there is no workflow ensuring approved, current `ONLINE_READING` rights before publication or content delivery.
9. **No protected reader or entitlement-authorised content endpoint.** The most important product security boundary does not exist in code.
10. **No operational production foundation.** No API/web Dockerfiles, CI/CD, secrets manager, monitoring/alerting, backup automation, restore drill, staging configuration or rollback runbook is included.

## Immediate security findings

- **Do not deploy publicly or store real manuscripts, legal evidence, payment data or personal customer data.**
- Session tokens are high-entropy random values and only SHA-256 hashes are stored; this is a sound baseline. Cookie flags include HttpOnly and SameSite=Lax, with Secure in production.
- Passwords use Argon2id. Email verification tokens are random, one-time, expiring and stored as hashes.
- Email verification is not delivered by email. In development, the raw token is printed to stdout; production suppresses it. Production registration therefore cannot complete until a real mail provider is integrated.
- Login originally disclosed whether an account needed verification versus invalid credentials; the response is now unified. Timing-based account discovery is still possible and should be addressed with a carefully designed dummy-hash path and abuse monitoring.
- Redis rate limiting fails closed when Redis is unavailable. The limiter is a fixed-window baseline, not a complete abuse defence.
- Origin checking is a useful browser CSRF baseline, but requires integration tests and deployment-specific review of proxy, origin and cookie behavior.
- The role guard depends on roles being populated by trusted server-side authentication. No role seed/provisioning workflow or fine-grained permission system exists.
- The audit-log model is not yet enforced by services and is not tamper-evident merely because hash-related columns exist.
- The schema does not yet implement all foreign-key relationships, state constraints, retention rules or financial invariants needed by the full product.

## Prisma and authentication review

### Prisma
- PostgreSQL datasource and Prisma Client generator are configured.
- Core early models exist.
- No migration files or seed script are present.
- Added this increment: `LicenceRecord.rightsHolderId` and `reviewerId` are now explicit `User` relations with supporting indexes; `Entitlement` now has `@@unique([userId, publicationId])`.
- Still required: validate with the pinned Prisma CLI, generate client, create and test a baseline migration, seed only safe baseline roles, and review all relation deletion policies and financial/rights constraints.

### Authentication
- Registration normalises email and hashes passwords with Argon2id.
- Verification token consumption uses a conditional update inside a transaction.
- Login creates an opaque random server-side session; each protected request resolves the cookie hash against PostgreSQL.
- Logout revokes the current session.
- Added this increment: duplicate registration races now map Prisma unique-constraint conflicts to a controlled 409; login uses a unified failure message; rate limiting has independent IP and hashed-account counters.
- Still required: dummy-hash timing equalisation, password reset, email delivery, session lifecycle management, security event logging, tests, and a documented trusted-proxy deployment configuration.

## Build and runtime verification

- Node.js 22.16.0 and npm 10.9.2 are available in the inspection environment.
- `pnpm` is not installed. Corepack attempted to download the pinned pnpm 10.6.0 but registry DNS failed (`EAI_AGAIN registry.npmjs.org`).
- Dependencies are not installed and there is no lockfile. Consequently, TypeScript builds, Prisma validation/client generation, migrations, runtime API/web startup and tests could not be run.
- Docker is not installed in the inspection environment. PostgreSQL, Redis and MinIO Compose startup could not be tested.
- These are environment limitations, not passing checks.

## Prioritised next implementation sequence

1. Restore reproducible package installation (lockfile, package manager) and get clean builds/typechecks passing.
2. Validate and migrate the Prisma schema; add seed strategy and database integration tests.
3. Complete identity: email delivery, password reset, session inventory/revocation, timing-safe login failure and security events.
4. Build a complete role/permission provisioning and enforcement model.
5. Implement private storage bootstrap and quarantine ingestion with file validation, malware scanning and worker isolation.
6. Implement licence submission, evidence review, approval, expiry/revocation and fail-closed policy service.
7. Implement publication lifecycle and catalogue APIs/UI.
8. Implement entitlement service and protected reader delivery, with per-request authorization and automated negative tests.
9. Add payment provider abstraction and verified webhook/ledger flows only after legal/account readiness.
10. Keep Exchange disabled until the legal model and transfer invariants are approved; then implement atomic entitlement transfer.
11. Add moderation/admin workflows, CI/CD, monitoring, backup/restore, penetration testing and deployment runbooks.

## Changes made during this audit

- Added relational `User` relations for licence rights holders and reviewers.
- Added a composite unique constraint preventing duplicate entitlement rows for the same user/publication.
- Strengthened auth rate limiting with separate atomic IP and hashed-account counters (email is never written into Redis keys).
- Unified login failure messaging for invalid credentials and accounts not eligible to sign in.
- Handled registration unique-constraint races without returning an unhandled server error.
- Normalised the configured CORS origin to the already-validated origin.
- Made the role guard fail closed if the authenticated roles collection is malformed.
- Updated project documentation to distinguish implemented source from verified behavior.

**Validation state of these changes: source-edited, not compiled or runtime-tested because dependency installation and Docker are unavailable in this environment.**


## Follow-on implementation update — 24 December 2026

The initial audit findings above are a historical snapshot. Since that review, the repository has been extended with the following source-level work:

- Password recovery request and completion endpoints, 30-minute hashed single-use tokens, Argon2id password replacement, atomic session revocation and invalidation of other reset tokens.
- Resend verification endpoint with generic public response and one-active-token behavior.
- Resend transactional email adapter for verification and password recovery. Production requires `RESEND_API_KEY` and `RESEND_FROM_EMAIL`; frontend links require the configured `WEB_URL`.
- Login dummy-hash verification for unknown accounts to reduce basic timing-based account enumeration.
- Five-minute throttled session activity updates, alongside the previously added session inventory/revocation endpoints.
- Default `READER` role assignment during registration and safe self-service `AUTHOR` role assignment. Privileged operational roles remain non-self-assignable.
- Authenticated profile read/update APIs, author dashboard API scoped to the caller's own publications, and Next.js account, identity and author workspace pages.
- Jest / ts-jest tests have been authored for password recovery and profile/author-service behavior. They have not been executed.

### Updated verification state

- JSON manifests parse successfully.
- All 40 TypeScript / TSX source and test files pass TypeScript syntax transpilation. This checks syntax only; it is not a semantic typecheck or application build.
- A full `tsc --noEmit` attempt cannot resolve application dependencies because no `node_modules` tree is installed.
- Package registry access fails with `EAI_AGAIN`; pnpm, Prisma CLI and Docker remain unavailable. No migration, database integration, Jest test, Next.js production build or browser E2E test is claimed as passing.

The repository remains unsuitable for production deployment. The database migration baseline and reproducible lockfile are still the immediate blocking tasks before database-dependent features can be accepted.
