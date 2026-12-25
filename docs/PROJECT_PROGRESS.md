# FOLIO Project Progress

Last updated: 2026-12-24

## Current phase
Phase 14 production hardening and deployment scaffolding is added; reproducible dependency installation, clean database baseline, Prisma validation, container execution, sandbox testing and runtime acceptance remain pending

## Implemented in the repository
- pnpm workspace and Turborepo configuration
- Next.js frontend starter page and initial visual identity
- NestJS API with `/api/v1/health`
- PostgreSQL / Prisma models for users, profiles, roles, publications, versions, private files, licences, rights, licence evidence, entitlements, sessions, audit logs and one-time auth tokens
- Prisma service with connection lifecycle hooks
- Registration using Argon2id password hashing
- Email verification and password recovery through a Resend adapter; development without provider credentials logs one-time tokens, while production requires provider configuration
- Login, logout, current-user, password recovery, verification resend and session inventory/revocation endpoints using opaque server-side sessions; only SHA-256 token hashes are stored
- HttpOnly, SameSite=Lax session cookie; Secure is enabled in production
- Session guard, role metadata decorator and role guard; new users receive READER and may self-enable only AUTHOR
- Request DTO validation through NestJS ValidationPipe
- Docker Compose for PostgreSQL, Redis and local MinIO
- Architecture, licensing and reader-security notes
- Secure PDF/EPUB manuscript ingestion with private quarantine, ClamAV scanning and owner-scoped APIs
- Versioned rights declarations, private evidence intake, human reviewer workflow, reviewer conflict checks, revocation/expiry controls and author/reviewer interfaces

## Not yet implemented
- Dependency installation, lockfile generation and build verification
- Prisma schema validation and migration generation/application
- Execution and expansion of automated tests for all auth/profile/role boundaries
- Production Resend configuration/domain verification and real delivery tests
- Runtime verification of Redis rate limiting, Origin / Fetch Metadata CSRF baseline and security headers
- Private bucket provisioning and bucket policies
- Durable scan/conversion background workers, evidence rescan/retry and retention cleanup
- Publisher onboarding and dedicated creator verification records
- Scheduled licence expiry processing and reviewer recusal/appeal workflows
- Runtime acceptance of protected reader/session delivery and supervised asset worker
- Payment sandbox acceptance, provider-side reconciliation, disputes/chargebacks, tax/invoice reporting and automated bank payouts
- Conditional exchange/entitlement transfers (Phase 10), community and full administration/moderation workflows
- CI/CD, monitoring, backups, restore drills and production deployment

## Security status
This is a source-level development foundation, not a production-ready application. Do not deploy publicly or store real manuscripts, payment data or legal evidence yet. In particular, verify rate limiting and CSRF protections, configure and test transactional email, add secret management, monitoring and automated security tests before production. Account authentication does not grant reading or download permissions.

## Verification
All JSON files parse successfully. All TypeScript / TSX source files pass syntax transpilation, but semantic typechecking cannot resolve dependencies because packages are not installed. Package registry DNS access is unavailable. Prisma validation, migrations, runtime tests and container startup therefore remain unverified.

## Next tasks
1. Restore package manager access, install exact dependencies and commit a pnpm lockfile.
2. Validate the Prisma schema, generate the client, create a baseline migration and exercise clean database setup.
3. Run and fix API/web typechecks, Jest tests and production builds; verify browser cookie and email flows.
4. Complete publisher onboarding, permission provisioning, security event/audit enforcement and remaining identity lifecycle workflows.
5. Validate and supervise manuscript scanning/conversion and payment workers, retry and retention policies.
6. Finish reviewer assignment, recusal, appeals and scheduled licence-expiry processing; continue with Phase 10 exchange, community and complete administration workflows.

## Phase 2.2 — Security and runtime baseline (source implemented; validation pending)
- Added Helmet security headers and a restrictive baseline Content Security Policy.
- Added exact-Origin enforcement for state-changing browser requests and rejection of cross-site Fetch Metadata.
- Added Redis-backed atomic fixed-window rate limits for registration, login and email verification; fail-closed when Redis is unavailable.
- Added `/api/v1/health/live` and `/api/v1/health/ready`; readiness checks PostgreSQL and Redis.
- Added `docs/SECURITY_BASELINE.md` with implemented controls and explicit pre-production requirements.

### Remaining for Phase 2.2
- Install dependencies and verify package compatibility / TypeScript compilation.
- Add automated tests for origin enforcement, rate limiting, readiness, and auth flows.
- Configure trusted proxy handling for the eventual deployment; do not trust arbitrary forwarded IP headers.
- Add security audit events and session-management endpoints.

### Current verification status
No dependency installation, TypeScript build, Prisma validation, database migration, Docker startup or automated test suite has succeeded in this environment. This remains source-level implementation, not a production release.


## Phase 1 — repository audit (24 December 2026)

- Completed a source-level audit of the supplied archive; detailed findings are in `docs/REPOSITORY_AUDIT_2026-12-24.md`.
- Confirmed this is an early foundation, not a working marketplace or production deployment.
- Identified missing migrations/lockfile/tests and the absence of ingestion, licence review, reader, entitlement, payment, exchange, community and admin implementations.
- Hardened schema integrity: licence rights-holder/reviewer foreign-key relations and unique user/publication entitlement rows.
- Hardened identity baseline: registration unique-race handling, unified login failure messaging, hashed-account plus IP rate limiting, CORS origin normalisation and defensive RBAC checks.
- Build/runtime verification remains blocked: Corepack could not download pnpm because registry DNS was unavailable; Docker is not installed. No build, Prisma validation, migration, container startup or tests are claimed as passing.

### Immediate next milestone
Restore a reproducible dependency install (pnpm lockfile and package resolution), then run typechecks/builds and Prisma validation before proceeding to database migrations and identity tests. Do not move to production or accept real user content yet.

## Phase 2.3 — Identity lifecycle hardening (source implemented; validation pending)

- Email verification now activates only accounts still in `PENDING_VERIFICATION` with no prior verification timestamp. This prevents an old verification token from reactivating a suspended/deleted account.
- Login records a bounded user-agent string and a one-way hash of the request IP with each session; raw IP values are not stored in the session record.
- Added authenticated session inventory (`GET /api/v1/auth/sessions`) with current-session identification.
- Added owner-scoped session revocation (`POST /api/v1/auth/sessions/:sessionId/revoke`) and revoke-other-sessions (`POST /api/v1/auth/sessions/revoke-others`).
- Extended `UserSession` with `lastSeenAt`, `userAgent`, and `ipHash`, plus an index for active-session lookups.

### Phase 2.3 limitations / acceptance still open
- The schema change requires a Prisma migration; migration generation/application is blocked until the package toolchain and PostgreSQL are available.
- Session `lastSeenAt` is currently the creation timestamp; request-by-request activity tracking is intentionally not enabled until a throttled update strategy is added.
- No session listing/revocation automated tests have run.
- Password reset, verified email delivery, account deletion workflow, login history/security notifications, and device/session policy remain incomplete.
- No build, typecheck, Prisma validation, migration, or runtime test is claimed as passing.


## Phase 2.4 — Account recovery and session activity (source implemented; validation pending)

- Added `POST /api/v1/auth/password/forgot` with a generic response to reduce account enumeration. Only active, email-verified accounts receive reset tokens.
- Added `POST /api/v1/auth/password/reset`; reset tokens are 32-byte random values, SHA-256 hashed at rest, expire after 30 minutes and are single-use.
- Password reset uses Argon2id and atomically consumes the token, changes the password, revokes all active sessions and consumes other outstanding reset tokens.
- Added a Resend-based transactional email adapter using Node's built-in `fetch`; production requires `RESEND_API_KEY` and `RESEND_FROM_EMAIL`. Development logs reset/verification tokens only when email credentials are absent. Provider failures are logged and not reported as successful delivery to internal logs.
- Registration now delegates verification email delivery to the same adapter.
- Added a rate-limited verification resend endpoint with a generic public response and one-active-token behaviour.
- Session `lastSeenAt` is refreshed at most once per five minutes during authentication to avoid a database write on every request.
- Added Jest / ts-jest service tests for password reset response behaviour, token generation, session revocation and consumed-token rejection.

### Phase 2.4 remaining acceptance items
- Install dependencies and generate a reproducible lockfile.
- Run the new Jest suite and fix any failures.
- Run Prisma validation, generate the Prisma client, and create/apply the initial migration against a clean PostgreSQL database. The schema itself did not change in this milestone; the repository still has no committed migration history.
- Run API and web typechecks/builds.
- Add browser reset-password and email-verification pages.
- Configure and test a real transactional email sender/domain before production.

### Environment verification
- Node.js 22.16.0 and npm 10.9.2 are available.
- `pnpm` is not installed. A package-registry lookup failed with `EAI_AGAIN` (DNS/network unavailable), so dependencies could not be installed.
- Docker is unavailable in this environment. No Jest, TypeScript, Prisma, migration, container or runtime check is claimed as passing.


## Phase 3.1 — Profile and author workspace foundation (source implemented; validation pending)

- Added authenticated `GET /api/v1/profile/me` and `PATCH /api/v1/profile/me` endpoints. Profile responses exclude credentials and session secrets; editable fields are limited to display name and biography.
- Added self-service `POST /api/v1/profile/me/author`, which atomically creates/uses the `AUTHOR` role and assigns it to the current user. This path cannot assign privileged operational roles.
- Added `GET /api/v1/author/dashboard`, protected by session and role guards, with publication counts and a bounded latest-publications view scoped to the authenticated author.
- Added ProfilesModule and wired it into the existing NestJS application.

### Phase 3.1 remaining acceptance items
- Execute the authored profile-service tests and expand tests for controller-level role/ownership boundaries.
- Build the Next.js profile editor and author dashboard UI.
- Design publisher onboarding and verification separately; it must not be self-granted like the AUTHOR role.
- Add dedicated creator identity/verification records after the base migration is generated and database baseline is tested.


## Phase 2.5 / Phase 3.2 — Web identity and creator UI (source implemented; validation pending)

- Added Next.js client pages for registration, sign-in, email verification, resend verification, password reset request and password reset completion.
- Added an authenticated account page with profile editing, sign-out, active-session inventory and session revocation, plus self-service author workspace activation.
- Added an author dashboard page that consumes the protected author API and displays server-derived publication metrics.
- Added a shared API helper that sends cookies with cross-origin requests and presents backend validation messages.
- Added responsive styling that follows the existing FOLIO wine / warm-paper visual system; homepage navigation now exposes sign-in and registration.
- Added `NEXT_PUBLIC_API_URL` to `.env.example` for the browser-facing API origin.

### UI validation still required
- Run Next.js TypeScript checks and production build after dependencies are installed.
- Test cookie behaviour in the actual browser on the configured frontend/API origins.
- Run full sign-up → verification → sign-in → profile → author onboarding → sign-out journeys.
- The author dashboard currently reports the existing publication model only. Manuscript submission, catalogue management and publisher dashboard are not yet implemented.


## Latest validation snapshot — 24 December 2026

- 40 `.ts` / `.tsx` source and test files passed TypeScript syntax transpilation at the earlier Phase 3 checkpoint. This does not establish type correctness.
- JSON manifests parse successfully.
- Full API typecheck reports unresolved modules and global test types because dependencies are not installed; this is an environment/toolchain blocker, not a passing check.
- No `pnpm`, Prisma CLI or Docker binary is available. The npm registry lookup failed with `EAI_AGAIN registry.npmjs.org`.
- Nine Jest service tests have been authored but not executed. No migration, PostgreSQL integration, production build, browser session test or E2E flow has passed.

## Next work sequence (continue without phase-by-phase approval)

1. Restore package manager access, install exact dependencies and commit a pnpm lockfile.
2. Validate the current Prisma schema, generate the client, create a baseline migration and exercise clean database setup.
3. Run/fix API and web typechecks, Jest tests and production builds.
4. Complete publisher onboarding, permission provisioning, security event/audit enforcement and remaining identity lifecycle workflows.
5. Implement private manuscript ingestion, quarantine, file-signature validation, malware scanning and processing workers.
6. Implement rights/licence submission and human review before publication can be published or read.
7. Implement publication management, catalogue, reader authorization and user library.
8. Implement payments, royalties and legally gated entitlement transfer.
9. Add community/moderation/admin workflows, then production operations, backup/restore, CI/CD and release testing.


## Phase 4 — Secure manuscript ingestion (source implemented; runtime acceptance pending)

- Added author-only `POST /api/v1/manuscripts` with multipart upload handling, 50 MB cap, bounded multipart fields and a Redis-backed per-account/IP upload rate limit.
- Added backend content validation: PDF signature detection and EPUB ZIP structure validation (`mimetype`, `META-INF/container.xml`, entry-count and declared uncompressed-size bounds). Client MIME headers are not trusted.
- Added private S3-compatible storage adapter. Original bytes are placed under random `quarantine/` object keys in the configured private originals bucket. A clean scan promotes the object to a random `originals/` key; malware-positive or unscanned files remain quarantined. The API does not return the bucket, key, signed URL or public URL, and no original-file download route is implemented.
- Added SHA-256 checksum storage, sanitized display filename, uploader ownership metadata and a `PublicationFile.uploadedById` relation. Added an additive SQL migration; it is not a fresh database baseline.
- Added ClamAV `clamd` INSTREAM scanning. Only a successful clean scan produces `DocumentStatus.CLEAN`; infected, failed or unavailable scans remain non-public and cannot be submitted. Production startup requires `CLAMAV_HOST`.
- Upload transaction creates an owned DRAFT publication, file record and version. If the database transaction fails, the service attempts to remove the stored object.
- Added owner-scoped manuscript list/details APIs and an author workspace manuscript-upload/list page. Responses intentionally omit object keys and bucket names.
- Added 11 new API unit tests covering PDF/EPUB validation, malformed files, upload ownership metadata, scanner-unavailable/infected states, response secrecy and cleanup after database failure. Added `docs/MANUSCRIPT_INGESTION.md` and `scripts/provision-local-minio.sh` with private storage/scanner setup and explicit acceptance gaps.

### Phase 4 remaining acceptance items
- Restore dependency installation, generate lockfile and run API/web typechecks, Jest and production builds.
- Generate a complete baseline Prisma migration and apply baseline plus additive uploader migration to an empty PostgreSQL database.
- Exercise private MinIO/S3 bucket configuration and verify anonymous access is denied.
- Exercise ClamAV clean, infected, timeout and unavailable responses.
- Add durable background scan/retry and isolated document-conversion workers.
- Add integration tests for upload ownership, private storage, failed DB transactions, rate limits and no original-file route.
- Add file retention/deletion and operational monitoring policies.
- Implement licence evidence and human review before submissions can be approved or published (Phase 5).

### Current Phase 4 security status
The API has no public object-serving endpoint. All new uploads are created as DRAFT publications. A scanner-unavailable upload remains `UPLOADED`; scanner errors are `FAILED`; detections are `INFECTED`. None of these states grants publication or reader access. The source implementation has not been run against live PostgreSQL, MinIO or ClamAV in this environment.


### Latest Phase 4 static checks — 24 December 2026

- 51 TypeScript/TSX files pass syntax transpilation with the globally available TypeScript compiler. This is syntax-only validation, not semantic typechecking.
- Root/API/web package JSON manifests parse successfully.
- The MinIO provisioning shell script passes `sh -n`.
- The embedded EPUB test fixture was opened independently and verified to contain the required uncompressed `mimetype` entry and container metadata.
- There are 20 API Jest test cases authored across four spec files; they have not been executed because dependencies are unavailable.
- `npm install` timed out while attempting registry access; offline install confirmed the AWS SDK package metadata is not cached. No lockfile or complete dependency installation was generated.
- `tsc --noEmit` remains blocked by unresolved dependencies and the ungenerated Prisma Client. No successful typecheck, build, migration or integration test is claimed.


## Phase 5 — Rights declaration, licence evidence and human review (source implemented; runtime acceptance pending)

- Extended the existing Prisma licence models rather than replacing them: licences now carry version numbers, rights-holder declaration metadata, territory mode/country restrictions, effective and expiry dates, and a reference to the exact `PublicationVersion` assessed.
- Added explicit `DRAFT` and `NEEDS_CHANGES` states, reviewer-decision/evidence enums, `LicenceReview` history, evidence uploader metadata, evidence MIME/size/status fields and indexes.
- Added additive PostgreSQL migration `20261224000002_licence_review_workflow`. It backfills per-publication licence version numbers before adding uniqueness. This migration assumes the earlier core schema and uploader migration have already been applied; the repository still requires a true clean-install baseline migration.
- Added author APIs to create/update a private draft application, upload evidence, submit an application and list/read their applications. Applications are restricted to the publication creator/rights-holder and require the current manuscript version to be malware-clean.
- Rights declarations require an explicit allow/deny value for every `LicenceRightType` exactly once. `ONLINE_READING` is mandatory; paid publications also require `COMMERCIAL_DISTRIBUTION`. Worldwide vs. country-specific territory is validated, along with effective/expiry dates.
- Added private evidence intake for PDF/PNG/JPEG up to 20 MB. Actual file signatures and filename extensions must agree. Evidence is checksum-recorded, stored in the private S3-compatible bucket and scanned with ClamAV. Unavailable, failed or infected scans never become CLEAN and cannot be submitted/inspected. Evidence content is served only by an authenticated attachment endpoint after owner/reviewer checks.
- Added reviewer queue, application detail, atomic claim and decision endpoints. Reviewer roles are enforced server-side; creator/rights-holder self-review is denied; only the claimed reviewer may decide. Approval is blocked when the reviewed manuscript version is no longer the current clean version, evidence is not clean, rights are incomplete, or the rights period is not currently effective.
- Decisions distinguish APPROVE, REQUEST_CHANGES and REJECT, include an author-visible reason and separate internal notes, and update publication status transactionally. Administrative revocation and overdue-expiry processing suspend the publication and record a decision/audit event.
- Added role-definition seeding for READER/AUTHOR/PUBLISHER/REVIEWER/MODERATOR/ADMINISTRATOR/SUPER_ADMINISTRATOR. It intentionally does not assign privileged roles; operator-controlled assignment instructions are documented in `docs/LICENSING.md`.
- Added author licence-submission and reviewer queue interfaces, plus responsive styling. The reviewer screen allows authorised reviewers to claim applications, inspect malware-clean evidence via authenticated attachment delivery, and record decisions.
- Added six licence policy/unit tests covering complete rights declarations, online-reading requirements, paid distribution permission, territory declarations, content-signature validation and self-review conflicts.
- Added PostgreSQL advisory-lock serialization for hash-linked audit writes to reduce concurrent chain forks. Evidence uploads, claims, submissions, reviews and lifecycle decisions append audit events. Submission/review/evidence-write operations use serializable transactions to reduce concurrent state changes. This is not a substitute for database-level immutable/WORM retention or externally protected audit export.

### Phase 5 remaining acceptance items
- Install dependencies, generate Prisma Client, run `prisma validate`, generate/apply the migration and run API/web typechecks/builds and Jest.
- Validate the SQL migration against a database created from the repository's missing clean-install baseline; test backfill with legacy licence/document records.
- Integration-test object storage, ClamAV, author isolation, reviewer conflict checks, review-claim races, evidence attachment access and publication status transitions.
- Add a scheduled worker for licence expiry rather than relying only on the administrative expiry-processing endpoint.
- Add evidence quarantine cleanup/rescan/retry, retention limits, reviewer assignment/recusal and formal appeal controls.
- Have qualified Indian legal professionals review declarations, acceptable evidence, author contracts, distribution rights and the distinction between internal approval and legal ownership verification.

### Phase 5 static validation — 24 December 2026
- 60 TypeScript/TSX files transpile without syntax diagnostics after the final Phase 5 edits.
- 27 Jest test cases are authored across the API test suites; none have been executed in this environment.
- Full API typecheck remains blocked because project dependencies and generated Prisma Client are absent. This is not a passing typecheck.
- PostgreSQL migration, Prisma validation, Jest, browser flow, integration checks and production build remain unexecuted in this environment.


## Phase 6 — Publication management and discovery catalogue (source implemented; runtime acceptance pending)

- Extended the existing publication schema with slug, ISBN, edition, publication date, cover metadata, featured flags/timestamps, publication date, an optional publisher profile and explicit pointers to the exact published manuscript version and approved licence.
- Added `PublisherProfile`, `Category`, `Tag`, `PublicationCategory` and `PublicationTag` relational models. Added additive migration `20261224000004_publication_catalogue`, with a slug backfill for current publications, uniqueness/indexes and foreign keys. Like earlier migrations, this is not a clean-install baseline.
- Added idempotent controlled-category seeding (`pnpm db:seed-catalogue`) for academic, comics, education, fiction, history, literature, non-fiction, poetry, science/technology and self-development.
- Added author-only metadata editing for owned DRAFT/REJECTED publications: title, subtitle, description, language, ISBN, edition, publication date, integer minor-unit price/currency, category assignments, tags and optional verified publisher association. Under-review, approved and published records cannot be mutated through this route.
- Added private cover ingestion for PNG/JPEG/WebP (5 MB maximum), actual signature/extension matching, SHA-256, upload rate limiting, ClamAV scanning and private object storage. Only a successful clean scan attaches the cover; SVG and unrecognised formats are rejected. Author cover preview is authenticated and no object key is returned.
- Added explicit author publish action. It requires publication status APPROVED, a current CLEAN manuscript version, a current/effective APPROVED worldwide licence for that exact version, ONLINE_READING permission and COMMERCIAL_DISTRIBUTION for paid publications. Publishing uses a serializable transaction and stores the exact version/licence pointers on the publication, plus an audit-chain entry.
- Added public catalogue listing/detail/category routes with server-side eligibility filters on every request: PUBLISHED state, exact linked clean version, exact linked approved licence, valid date range, worldwide territory and online-reading right. Paid items additionally require commercial distribution. Suspended/deleted creators and unverified/inactive linked publishers are excluded.
- Added search across title/subtitle/description/author/tags, category/language filters, pagination, recent/title/featured sorting, author pages and verified publisher pages. Public responses do not include original manuscript or evidence storage keys, bucket names, file IDs or original URLs.
- Added publisher profile save route gated by the operator-provisioned PUBLISHER role, plus administrator verification/unverification and publication feature controls. Unverification suspends currently published publisher-linked books instead of silently continuing to expose them. Sensitive catalogue actions append audit-chain entries.
- Added public catalogue/detail, author and publisher pages; author publication list/editor, cover upload and explicit publish action; publisher profile setup form; responsive editorial catalogue styling; home-page discovery navigation.
- Added nine publication service tests for ownership boundaries, explicit price handling, exact clean version and licence checks, online-reading and commercial rights requirements, publish pointer binding, public query scoping, SVG rejection and paid-currency validation.

### Phase 6 remaining acceptance items
- Run `prisma format` and `prisma validate` against the updated schema; generate Prisma Client; apply all migrations to both existing and clean PostgreSQL databases once a true baseline migration exists.
- Install dependencies and run API/web semantic typechecks, Jest, lint and Next production build. Current environment has no pnpm installation/cache and Corepack cannot reach the npm registry, so these checks cannot be truthfully marked passed here.
- Integration-test publish/expiry/revocation race conditions and ensure every publication status change is consistent with the exact licence/version pointers.
- Test private cover object storage, scan timeout/unavailable/infected behavior, cleanup failures and owner-only preview against MinIO/ClamAV.
- Add cover image decode/re-encode/thumbnail generation before serving arbitrary uploaded cover binaries at scale.
- Complete publisher role provisioning and identity verification procedures; publisher self-registration is deliberately not enabled.
- Add catalogue analytics/trending only after event collection and privacy policy exist; current `featured` is administrator-curated, not a fabricated popularity metric.
- Complete legal review of publishing agreements, cover/image rights, author/publisher identity checks, pricing and metadata representations.

### Phase 6 static validation — 24 December 2026
- 76 TypeScript/TSX files transpile with zero syntax diagnostics using the globally available TypeScript 5.8.3 compiler. This is syntax-only validation, not semantic typechecking.
- Root package JSON and category seed script parse as JavaScript; SQL migration has not been executed against PostgreSQL.
- Nine new publication-service Jest cases are authored; Jest has not run because workspace dependencies are unavailable.
- Prisma schema validation, migration execution, API/web typechecks, lint, browser flows, external storage/scanner integration and production builds remain unverified.


## Phase 7 — Protected reading engine (source implemented; runtime acceptance pending)

- Added a separate private reader-assets bucket adapter. Original files continue to use the private originals bucket; derived pages/chapters use `S3_BUCKET_READER`. The local MinIO provisioner already creates both buckets and disables anonymous access.
- Added `ReaderAssetJob` and `PublicationAsset` schema models. Every successful publication now enqueues one durable job for the exact published `PublicationVersion`. Migration `20261224000005_protected_reader` creates the job/assets tables, reader session and annotation tables, and backfills currently published clean versions into the queue.
- Added a separate worker entry point (`pnpm reader:worker`) using PostgreSQL `FOR UPDATE SKIP LOCKED`. It recovers jobs stuck in PROCESSING for more than 30 minutes, retries up to five attempts and records a bounded error message on terminal failure.
- Added PDF rendering through `pdfinfo`/`pdftoppm` into bounded PNG page assets, with configurable page/derived-byte limits and per-page timeouts. Added EPUB spine parsing through `yauzl`; XHTML is converted to plain text after removing active/embedded markup. The worker never writes archive entry paths to the filesystem.
- Worker verifies the source SHA-256 against both PublicationFile and PublicationVersion, rechecks PUBLISHED/current-version/effective approved worldwide ONLINE_READING rights, stores derived assets under a new private attempt prefix, and commits the complete asset manifest only after a serializable publication/version recheck. Failed attempts attempt to remove their uploaded objects; obsolete assets are removed after successful replacement.
- Added reader sessions with a separate random 256-bit token whose hash alone is stored. Sessions are bound to the authenticated account session and exact publication version/licence, expire after 30 minutes idle and eight hours absolute, and have a three-active-session cap.
- Every reader content/annotation/progress request revalidates the user's active account and authentication session, active entitlement, publication state, creator state, exact version/licence pointers, current licence validity/territory/rights, and source-file clean status. Derived assets are sequence/version scoped and SHA-256 checked after retrieval.
- Added Redis-backed session-scoped read rate limit, no-store asset delivery, strict content-type allowlist, nosniff/CSP/referrer/resource-policy headers and a per-session visible watermark code. The access token is held in browser memory by the reader page and is not placed in the URL or persistent web storage.
- Added reading progress, bookmarks, EPUB text highlights and private notes. Annotation records bind to publication version. Highlight offsets and selected text are checked against the actual private derived chapter.
- Added `/read/:slug` UI with PDF page images/EPUB text, progress, previous/next navigation, bookmarks, EPUB highlighting, notes, a security notice and explicit reader-session close. Publication detail pages now link to the protected reader.
- Added tests for entitlement/expiry denial, reader token requirements, derived asset checksum verification, missing assets, and EPUB text conversion. Updated publication publish tests to assert reader job enqueue.

### Phase 7 remaining acceptance items
- Run `prisma format` and `prisma validate`, generate Prisma Client and apply the additive migration against a database with the correct core baseline. This repository still does not contain a complete empty-database baseline migration, so clean installation remains blocked.
- Install dependencies, run API/web semantic typechecks, Jest, lint and Next production build. Current environment still does not have pnpm/workspace dependencies or PostgreSQL/Docker; static syntax checks are not a substitute for those tests.
- Install Poppler in the reader worker image and test ordinary, large, encrypted, corrupt and image-only PDFs under CPU/memory/time limits. Test valid EPUBs with nested paths, unusual XML namespaces, malformed metadata, large archives, image-only books and multilingual content.
- Test worker retry/recovery, `SKIP LOCKED` concurrent workers, source checksum failures, storage failures, object cleanup, job backfill and interrupted multi-object writes against PostgreSQL and MinIO.
- Complete reader API/browser E2E tests for account-session revocation, entitlement revocation, licence expiry/revocation, publisher suspension, wrong-user sessions, stale version pointers, rate limits, session limits and all annotation ownership boundaries.
- Add a scheduled orphan asset sweep and cleanup for reader sessions/jobs; formal retention and access-event monitoring still need policy and operations decisions.
- Burn user-specific watermarks into derived page images, after evaluating rights/privacy trade-offs and image-processing dependency security. Current UI watermark is a removable overlay and is explicitly not claimed as DRM.
- EPUB is intentionally text-only in this iteration. A future rich layout pipeline must sanitize and isolate markup before rendering. Scanned PDF pages need optional OCR before text highlight support.
- My Library/entitlement issuance and checkout are not yet implemented. Reader start fails closed without an active entitlement; Phase 8 will provide ownership/library workflows, with payment issuance later in Phase 9.

### Phase 7 static validation — 24 December 2026
- 90 TypeScript/TSX files passed TypeScript 5.8.3 parser/transpilation syntax inspection with zero syntax diagnostics. Nine JSON files parsed successfully. This is syntax-only validation, not semantic typechecking.
- 45 Jest test cases are authored across eight spec files. Jest has not run because workspace dependencies are unavailable.
- Static review tightened worker parity with the paid-publication commercial-rights gate, applied the derived-size cap during PDF/EPUB extraction (not only at upload time), prevented concurrent reader-session creation from exceeding the per-user cap by using a transaction-scoped PostgreSQL advisory lock, and fixed EPUB highlight whitespace-offset consistency.
- Migration backfill now queues only publications with the required ONLINE_READING right and, for paid editions, COMMERCIAL_DISTRIBUTION. SQL adds positive-size, sequence, MIME-kind and checksum constraints for derived assets.
- The worker depends on `pdfinfo` and `pdftoppm` in its runtime environment (available in the current inspection container but not bundled in the repository archive). It must be run in a restricted worker container with CPU/memory/time and network-egress controls.
- Prisma schema validation/generation, migration execution, semantic API/web typechecks, Jest, lint, Next production build, browser E2E, PostgreSQL/MinIO/worker integration and security testing remain unverified because dependencies and infrastructure are unavailable.
- No production-ready claim is made. Protected reading has a source implementation and explicit external runtime prerequisites; clean-install baseline migration, dependency installation, runtime integration and security testing remain release blockers.

## Phase 8 — My Library and entitlement lifecycle (source implemented; runtime acceptance pending)

- Added `EntitlementSourceType` (`LEGACY`, `PURCHASE`, `FREE_CLAIM`, `ADMIN_GRANT`, `TRANSFER`) and additive entitlement lifecycle fields: source, grantor, expiry, suspension metadata, revocation reason and update timestamp.
- Added actor foreign-key history attribution and supporting indexes while preserving the existing per-user/per-publication uniqueness constraint.
- Added the authenticated `/library` API with private, owner-scoped entitlement listing, progress and recent bookmark summaries, derived access eligibility, and owner-only entitlement history.
- Added idempotent free-claim issuance for publications explicitly priced at zero. Server-side issuance checks publication status, active creator account, exact published version/licence pointers, clean manuscript state, current approved worldwide licence, online-reading permission and (for paid publications) commercial-distribution permission.
- Added administrator-only grant, suspend, resume and revoke routes. Grants require a reason and active recipient; reactivation preserves the existing entitlement row and history. Resumption revalidates current publication/licence eligibility and expiry. Transferred entitlements cannot be administratively reactivated.
- Added lazy expiry materialisation with history records when a user's library is loaded. Protected reader session creation and every later reader authorisation now independently reject entitlements whose `expiresAt` has passed; suspension/revocation also blocks existing reader sessions.
- Added `/library` frontend with status filters, progress, recent bookmarks, access reasons and access history. Added account navigation and zero-priced publication claim flow. Paid checkout is explicitly not simulated and remains Phase 9.
- Added `docs/MY_LIBRARY_ENTITLEMENTS.md` describing lifecycle rules, API routes, security boundaries and remaining release acceptance.

### Phase 8 remaining acceptance items
- Validate Prisma schema and apply `20261224000006_entitlement_lifecycle` against PostgreSQL after the repository has a complete clean-install baseline.
- Run dependency installation, Prisma Client generation, Jest, API/web typechecks and production builds; current environment still lacks project dependencies, a working package registry connection and PostgreSQL.
- Add database-backed concurrency/security integration tests for duplicate claims, entitlement lifecycle races, expiry processing and cross-account history access.
- Add a scheduled global entitlement expiry worker and operational monitoring; library access currently performs bounded lazy expiry for the requesting user, while the protected reader enforces expiry on every request.
- Keep `PURCHASE` source issuance unavailable until Phase 9 verifies payment webhooks and financial records. Keep `TRANSFER` disabled until Phase 10 legal and licence controls.

### Phase 8 static verification snapshot — 24 December 2026

- 99 TypeScript/TSX source and test files passed syntax transpilation with zero syntax diagnostics. This is syntax validation, not full typechecking.
- Relative TypeScript imports resolved successfully; JSON package manifests parse successfully; schema/migration consistency spot-checks passed.
- Ten entitlement policy runtime assertions passed using the standalone policy module. The Jest suite includes 15 new entitlement cases, but the Jest runner itself is not installed/executed.
- A full API `tsc --noEmit` attempt is blocked by missing project dependencies, missing generated Prisma Client and missing Node/Express/Jest type declarations. It is not a passing typecheck.
- The Phase 8 migration is additive and assumes the existing core schema has been baselined; it is not a substitute for a clean database baseline.
- No PostgreSQL migration, generated Prisma Client, Jest suite, production build or browser journey is claimed as passing in this environment.

## Next planned milestone — Phase 9: Payments and financial infrastructure

Implement a payment-provider abstraction, checkout/order state, verified webhook processing, idempotency, refunds, payment reconciliation, integer-minor-unit accounting, royalty and platform commission ledger entries, author earnings and payout records. Payment success must never be inferred from the frontend, and `PURCHASE` entitlements must only be issued after verified payment settlement.


## Phase 9 — Payments and financial infrastructure (source implemented; runtime acceptance pending)

- Added a Razorpay provider adapter for INR server-side order creation, payment lookup, refunds, checkout HMAC verification and raw-body webhook HMAC verification. Provider credentials remain API-server-only; checkout fails closed unless all required keys/webhook secret and the explicit commission basis-points value are configured.
- Added server-priced checkout with order/item snapshots, unique user/idempotency-key constraints, per-user/publication advisory locking, integer minor-unit accounting and commission/author-earning snapshots. Checkout uses the published clean manuscript version and exact approved licence; the browser cannot set price or author commission.
- Added authenticated checkout callback verification which checks the HMAC, fetches payment state from Razorpay, and verifies provider order ID, amount, currency and `captured` status before settlement. `authorized` and `failed` notifications do not create entitlements.
- Added webhook raw-body support in Nest bootstrap and a signed Razorpay webhook route. Events are deduplicated using `x-razorpay-event-id`; only whitelisted settlement fields are stored, avoiding unnecessary contact/payment-method PII. The HTTP route durably queues and acknowledges; a separate worker fetches captured payment state from the provider before settlement. The worker uses `FOR UPDATE SKIP LOCKED`, retry backoff capped at twelve attempts, stale PROCESSING lock reclamation and a separate `pnpm payments:worker` process entrypoint. Added an administrator-only, reason-required, audited manual retry endpoint for failed inbox records. Payment-attempt transitions are monotonic so late/duplicate failed or authorised notifications cannot downgrade captured/refunded state.
- Added serializable/locked captured-payment settlement. A PURCHASE entitlement and ACCRUED author royalty are created only if publication status, creator status, exact published version/licence pointers and current licence rights remain eligible. Captured-but-ineligible orders are flagged for finance refund review rather than granting access.
- Added order history and author earnings pages, with private order scoping and money serialised as strings. Checkout loading remains active while the Razorpay modal is open to reduce accidental concurrent checkout launches.
- Added admin-only partial/full refund initiation with local amount reservation, stable receipt and Razorpay refund idempotency header, provider response checks, duplicate/out-of-order refund handling, full-refund entitlement revocation and integer-proportional royalty adjustment. Refund financial settlement is independently idempotent through `settledAt`; processed-but-unsettled refunds appear in reconciliation and can be reconciled under a row lock.
- Added financial reconciliation API for uncertain provider order states, received/processing/failed webhook events (with attempt count, retry time and lock metadata), pending/unknown refunds, processed-but-unsettled refunds and prepared payouts. Provider-order states with ambiguous outcomes are not automatically retried to avoid creating a second provider order and possible duplicate charge.
- Added royalty review and payout record lifecycle: ACCRUED → PAYABLE → PAYOUT_PENDING → PAID/REVERSED. Payouts can only include payable entries for one author/currency, and sales with pending refunds cannot be paid. Refunds are blocked once a payout on that sale is prepared/paid. Payout execution is a manual external transfer recorded with a transfer reference; no bank API or automated payout is implemented.
- Added transaction-bound hash-linked audit entries for order, provider order, captured payment, refund and payout/royalty transitions. Added `docs/PAYMENTS_FINANCE.md`.
- Added API, frontend, Prisma models and additive migration `20261224000007_payments_finance`, including orders, items, payment attempts, webhook events, refunds, royalties, payouts and payout lines. Refund rows have a separate `settledAt` marker to reconcile external processed state and internal ledger state separately.

### Phase 9 remaining acceptance items
- Generate Prisma Client and validate the complete schema/migration against PostgreSQL. The repository still does not have a true clean-install baseline migration; the Phase 9 migration assumes the earlier application schema and Phase 8 entitlement migration have been applied.
- Install workspace dependencies and run actual Jest suites, semantic API/web typechecks, lint, Next production builds and browser end-to-end checkout. Static TS syntax validation is not a typecheck.
- Use a Razorpay test account to run order creation, successful/failed payment, delayed authorisation/capture, duplicate/out-of-order webhooks, timeouts and local persistence outages. No live or test merchant account credentials are available in this environment.
- Review Razorpay refund idempotency header semantics with the specific account/product before go-live, and test network ambiguity/retries and amount/currency binding using provider sandbox.
- Deploy and supervise `pnpm payments:worker` alongside the API. Test worker crash/restart, stale-lock reclaim, multi-worker `SKIP LOCKED`, retry backoff/cap, audited manual retry, poison events, webhook acknowledgement latency, queue-age alerting and secret rotation/replay procedures.
- Implement provider-side reconciliation for provider orders whose create response may have been lost. Current API intentionally holds uncertain orders for manual review and does not repeat create-order automatically.
- Add settlement/chargeback/dispute handling, scheduled reconciliation, finance alerts, ledger exports and refund customer self-service after terms/policy review.
- Implement automated bank payout integration only after provider selection and account eligibility checks. Current payout records represent manual transfers and require an operator-supplied external reference.
- Add GST/TDS/invoicing, refunds/cancellations policy, reconciliation reports, payment provider eligibility and author commercial terms with qualified Indian legal/tax review.

### Phase 9 static verification snapshot — 24 December 2026
- Source and test files are subjected to TypeScript syntax transpilation, import-path checks, JSON parsing and ZIP integrity checks at packaging time. These checks do not provide semantic typecheck or runtime integration evidence.
- Jest tests for amount arithmetic, signature verification and payment-state ordering are authored but are not executed when dependencies are missing. Webhook inbox/worker integration tests (including `order.paid` payload handling) still require implementation and execution in a PostgreSQL-backed test environment.
- Prisma schema validation, generated client, PostgreSQL migration execution, webhook sandbox tests, payment/refund sandbox tests, payout operations, browser E2E and production builds remain unverified in the current environment.
- No production-ready or live-payment-ready claim is made. Configure only sandbox credentials after local dependencies/database are installed, and keep live credentials disabled until the acceptance items above pass.

## Next planned milestone — Phase 10: Conditional exchange and entitlement transfers

Add a disabled-by-default transfer workflow that checks the exact current licence rights and jurisdiction/contract configuration, atomically revokes the transferor entitlement and creates the transferee entitlement, prevents concurrent/double transfer, records transaction/royalty history, and fails closed when transfer/resale terms are missing. No resale permission is inferred from ordinary reading or commercial distribution rights.

## Phase 10 — Digital exchange and entitlement transfer workflow

**Source implementation added; settlement intentionally not enabled.** Added resale listings and buyer requests, with database constraints and audit records. Listing creation requires the seller's active entitlement and the exact current published licence to be approved, in date, and explicitly allow `RESALE`. Public discovery filters expired listings and ineligible publications. Buyer requests cannot be made by the seller; seller cancellation is limited to unrequested listings.

**Not implemented by design:** no transfer payment order, no secondary-sale royalty settlement, no entitlement ownership change, and no seller access revocation. These must be implemented together in a single verified settlement workflow after jurisdiction-specific legal review. Runtime database tests and Prisma migration execution remain pending alongside the existing environment validation backlog.

## Phase 11 — Community, verified reviews & moderation
- Added verified-purchase reviews: only active, unexpired PURCHASE or TRANSFER entitlements can submit a review; one review per reader/publication and per entitlement; ratings are constrained to 1–5.
- Added public review listing with rating aggregate, author responses, review reporting and user reporting.
- Added administrator moderation queue, hide/remove/restore actions for reviews, user-report resolution, and immutable moderation action records.
- Added database constraints, foreign keys, indexes, duplicate-report protection and bounded text fields.
- Moderation intentionally does not automatically suspend users or delete content. User reports require human review; report volume alone is not treated as proof of misconduct.
- Remaining: notification delivery for reports/responses, richer moderation workflows, spam/rate-limit policy, author-facing review dashboard, full UI, and runtime/database verification.

## Phase 12 — Notifications and engagement
- Added an authenticated in-app notification inbox with unread counts, per-item read, mark-all-read and independently configurable email notifications.
- Added durable email outbox state to notification rows; worker claims batches with PostgreSQL `FOR UPDATE SKIP LOCKED`, recovers stale locks, retries with bounded exponential backoff and marks terminal failures after eight attempts.
- Connected purchase confirmations to buyer and author in the same transaction as verified payment settlement and entitlement activation.
- Connected review submission, author responses, review moderation and user-report resolution to in-app notifications and queued email delivery.
- Added a notifications page and account/order navigation links; email opt-out is checked again immediately before sending so queued messages are suppressed after opt-out.
- Added migration `20261224120000_notifications_engagement` and `docs/NOTIFICATIONS_ENGAGEMENT.md`.
- Remaining: install dependencies, regenerate Prisma Client, validate/apply migrations, run API/web typechecks and tests, and exercise worker concurrency/retries/Resend sandbox and browser workflows. No push/SMS/digest/websocket delivery is included.

## Phase 13 — Administration, analytics and platform operations (source implemented; runtime acceptance pending)

- Added a server-authorized administrator API module. Every route requires a valid session and `ADMINISTRATOR` or `SUPER_ADMINISTRATOR` role; client-side route visibility is not treated as authorization.
- Added platform overview counts for users, authors, publications, paid orders, reviews, moderation reports, payment webhook backlog and failed email deliveries.
- Added 30-day financial aggregates for paid sales, platform commission, author royalties and paid payouts. The dashboard explicitly labels these as operational figures, not accounting statements.
- Added paginated user directory search by email/display name and controlled account status actions. Self-status changes, privileged administrator accounts and protected lifecycle states are rejected. Suspension revokes active sessions transactionally; reactivation requires a fresh login.
- Status changes append hash-linked audit events using the existing global PostgreSQL advisory lock (`905032851`) and event hash format.
- Added read-only audit log explorer and recent orders/publications views.
- Added responsive `/admin` web workspace and role-based entry link in account navigation.
- No new Prisma tables or migration are required in this phase.

### Phase 13 remaining acceptance items
- Run generated Prisma Client typecheck, API/web tests and production builds after dependency installation.
- Verify administrator role provisioning, endpoint authorization, account suspension/session revocation, audit-chain continuity and concurrent audit writes against PostgreSQL.
- Reconcile financial aggregates against Razorpay settlements, refunds, royalties and bank payouts before using them for formal reporting.
- Add backup/restore, alert delivery, operational health monitoring, audit verification/export, accounting exports, and controlled privileged-account recovery in subsequent operations work.


## Phase 14 — Production hardening and deployment infrastructure (scaffolding added; runtime acceptance pending)

- Added multi-stage Node 22 Dockerfiles for API and web; Next.js standalone output is enabled.
- Added production Compose topology with PostgreSQL, password-protected Redis, private MinIO, ClamAV, API, web, Caddy TLS reverse proxy and dedicated notification, payment and reader-asset worker processes. Database services are on an internal network; only Caddy publishes web ports.
- Added GitHub Actions workflow for dependency install, Prisma validation/client generation, typecheck, API tests and application builds.
- Added production environment template and preflight checks for secrets, placeholders and HTTPS URLs.
- Added PostgreSQL custom-format backup and guarded restore scripts, plus a deployment/recovery runbook.
- Added `.dockerignore` and documented release sequencing and operational prerequisites.

### Phase 14 remaining acceptance items
- Generate and commit `pnpm-lock.yaml`; replace temporary non-frozen installs in CI/Docker with frozen installs.
- Establish a complete initial database baseline before attempting a clean install; validate and apply all migrations against an empty PostgreSQL instance.
- Execute Docker builds/Compose startup, TLS issuance, health checks and all worker entrypoints in a provisioned environment.
- Run API/web semantic typechecks, automated tests, production builds, dependency/image scans and browser E2E.
- Configure cloud secret management, host firewall, WAF/rate controls, central logs/metrics/alerts, storage encryption and off-host encrypted backups.
- Perform and document database plus object-store restore drills; test payment/webhook/email/reader and security flows before any public launch.

### Phase 14 completion tracking update — 24 December 2026
- Added `docs/PHASE14_COMPLETION_TRACKER.md` with confirmed blockers and an evidence-based acceptance sequence.
- Added `scripts/phase14-static-audit.mjs` and `pnpm ops:audit` to report repository readiness without external dependencies. The audit is static and intentionally does not claim runtime acceptance.
- Current static audit confirms two blockers: missing `pnpm-lock.yaml` and missing complete initial database baseline. Docker CLI is unavailable in the current execution environment.
- A baseline has intentionally not been hand-authored: generate it with pinned Prisma 6.19.0 and prove the full migration chain against an empty PostgreSQL database.

### Phase 14 verification snapshot
- Static TypeScript transpilation, JSON parsing, relative import checks, shell syntax checks, production preflight positive/negative tests and archive integrity checks are run at packaging.
- No Docker, Prisma CLI, package installation, database migration, application build, container startup, TLS or worker runtime execution is claimed in this environment.


### Phase 14.2 engineering update — 24 December 2026
- Fixed API runtime image packaging to include workspace-level pnpm dependency links and the root virtual store; added Poppler and the Alpine C++ runtime library needed by protected PDF rendering/native modules.
- CI and both Docker builds now enforce `pnpm install --frozen-lockfile`; until the missing lockfile is generated and committed, these paths fail closed rather than resolving unpinned dependencies.
- Added a web healthcheck and made Caddy wait for API readiness.
- Added a guarded `scripts/create-clean-baseline.sh` generator using the pinned Prisma CLI. It requires explicit pre-launch migration-squash confirmation, archives the old additive migration history outside Prisma's active migrations directory, and refuses to modify files if Prisma cannot generate a plausible baseline.
- Added `scripts/phase14-acceptance.sh` / `pnpm ops:acceptance` for repeatable dependency, schema, typecheck, API test, build, audit, container and disposable-database checks.
- Expanded the static audit to 18 checks. Current result remains 2 blockers (lockfile and baseline), 1 warning (Docker CLI unavailable). Positive production-preflight test, JS syntax checks, shell syntax checks, YAML parsing and baseline safety-guard test pass.
- The package registry is unreachable in this execution environment; pnpm, Prisma CLI, Docker and PostgreSQL are unavailable. Therefore no lockfile, generated baseline, semantic typecheck, test suite, production build, container startup, database migration, payment sandbox or restore drill can be truthfully marked complete.
