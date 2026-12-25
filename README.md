<<<<<<< HEAD
# FOLIO

**Read. Publish. Exchange. Grow.**

An independent digital knowledge ecosystem built around verified publishing rights, protected reading and creator-friendly distribution.

## Requirements
- Node.js 22 LTS
- pnpm 10
- Docker Desktop / Docker Engine with Compose

## Setup

```bash
cp .env.example .env
pnpm install
docker compose up -d
```

**Database bootstrap is not yet ready for a clean installation.** The repository currently contains additive migrations but not a complete initial PostgreSQL baseline. Do not run `pnpm db:migrate` / `pnpm db:deploy` against a new database yet. Generate and inspect the pre-release baseline using `FOLIO_CONFIRM_PRELAUNCH_MIGRATION_SQUASH=YES pnpm db:baseline` only after confirming no deployed database depends on the existing migration history; see `docs/PHASE14_REMAINING_WORK.md`. After a real `pnpm install` generates and commits `pnpm-lock.yaml`, CI and container builds enforce frozen installs.

Web: http://localhost:3000  
API liveness: http://localhost:4000/api/v1/health/live
API readiness: http://localhost:4000/api/v1/health/ready  
MinIO console: http://localhost:9001

The MinIO service is for local development only. Create private buckets named `folio-originals-private` and `folio-reader-private`; do not make either bucket public.

## Important security notice
This remains an early development scaffold, not a production-ready application. Authentication, author workspace, private manuscript ingestion, licence review, publication management, public catalogue and a source implementation of protected reading have been added. Clean installation, database migrations, automated test execution, storage/scanner integration, reader worker execution and browser journeys remain unverified. Free entitlement claims, administrative entitlement lifecycle operations and the user library are now implemented in source. Payment-backed purchase issuance now has a source implementation, but Razorpay sandbox transactions, webhook worker operation, database migration and end-to-end acceptance remain unverified; live payment credentials must stay disabled. Digital exchange, community moderation and an initial administrator operations workspace are now implemented in source. Production-grade audit retention, financial reconciliation, backup/restore and deployment operations remain outstanding. Do not use real user data, live payment credentials, copyrighted manuscripts or legal evidence in this scaffold.

See `docs/PROJECT_PROGRESS.md` for implementation status and `docs/` for architecture and security invariants. Phase 14 blockers and the acceptance sequence are tracked in `docs/PHASE14_COMPLETION_TRACKER.md`; run `pnpm ops:audit` for a dependency-free static readiness check.


## Identity API (development foundation)

- `POST /api/v1/auth/register` — create a pending account. Passwords are hashed with Argon2id.
- `POST /api/v1/auth/verify-email` — consume a one-time verification token.
- `POST /api/v1/auth/verify-email/resend` — request a new verification token using a generic response.
- `POST /api/v1/auth/password/forgot` and `POST /api/v1/auth/password/reset` — request and complete single-use password recovery.
- `POST /api/v1/auth/login` — sets an HttpOnly session cookie after email verification.
- `POST /api/v1/auth/logout` — revokes the current server-side session.
- `GET /api/v1/auth/me` — returns the authenticated account.
- `GET /api/v1/auth/sessions`, `POST /api/v1/auth/sessions/:sessionId/revoke` and `POST /api/v1/auth/sessions/revoke-others` — manage active sessions.

The browser never receives a persistent bearer token in JSON. Session tokens are random opaque values; only their SHA-256 hashes are stored in PostgreSQL. Rate limiting and an Origin-based CSRF baseline exist in source but have not been runtime-tested. Password recovery and transactional email are implemented in source, but provider configuration and tests are still outstanding.


## Latest audit
See `docs/REPOSITORY_AUDIT_2026-12-24.md` for the repository audit, implementation status, security findings, validation limitations and prioritised next steps.


## Transactional email

Configure `RESEND_API_KEY` and `RESEND_FROM_EMAIL` for production email verification and password recovery. Use a quoted sender value such as `RESEND_FROM_EMAIL="FOLIO <noreply@your-domain.example>"`. Set `WEB_URL` to the actual frontend origin. In local development without email credentials, one-time verification and password-reset tokens are logged by the API for development only. Never use that mode in production.


## Account and creator APIs (development)

- `GET /api/v1/profile/me` and `PATCH /api/v1/profile/me` require a valid FOLIO session.
- `POST /api/v1/profile/me/author` enables the self-service author role for the signed-in user.
- `GET /api/v1/author/dashboard` requires the `AUTHOR` role and returns only the caller's own publication metrics.


## Web account routes

- `/register` — account creation
- `/verify-email` — verify or resend email verification
- `/login` — sign in
- `/forgot-password` and `/reset-password` — account recovery
- `/account` — profile and author workspace settings
- `/author` — protected author dashboard

Set `NEXT_PUBLIC_API_URL` to the browser-accessible API base URL (including `/api/v1`). For local development, the default is `http://localhost:4000/api/v1`.


## Manuscript ingestion

See [`docs/MANUSCRIPT_INGESTION.md`](docs/MANUSCRIPT_INGESTION.md) for upload workflow, private object storage configuration, ClamAV requirements and remaining acceptance checks.


## Rights and licensing workflow

Authors can start licence applications from `/author/licences`. Reviewer accounts can use `/review/licences` after an operator has assigned the `REVIEWER` role. The backend requires explicit rights declarations, clean scanned evidence and a human review decision before a publication can be approved. See `docs/LICENSING.md` for the lifecycle, role provisioning and remaining launch requirements.

After Prisma Client generation and database setup, role definitions can be created with `pnpm db:seed-roles`. This does not grant any privileged role to a user.


### Licence workflow API (development)

- `POST /api/v1/licences/publications/:publicationId/applications` — create a private versioned draft.
- `PATCH /api/v1/licences/:licenceId/draft` — edit an owned draft.
- `POST /api/v1/licences/:licenceId/evidence` — upload private PDF/PNG/JPEG evidence for malware scanning.
- `POST /api/v1/licences/:licenceId/submit` — submit a complete application for human review.
- `GET /api/v1/licences/me` and `GET /api/v1/licences/me/:licenceId` — inspect owned applications.
- `GET /api/v1/licences/review/queue`, `GET /api/v1/licences/review/:licenceId`, `POST /api/v1/licences/review/:licenceId/claim` and `POST /api/v1/licences/review/:licenceId/decision` — reviewer queue and decisions.
- `POST /api/v1/licences/admin/:licenceId/revoke` and `POST /api/v1/licences/admin/expire-overdue` — restricted administrative operations.
- `GET /api/v1/licences/:licenceId/evidence/:documentId/content` — authenticated attachment delivery for the owner or an authorised reviewer.

A review approval is not a legal ownership guarantee and does not itself publish a book. Rights and evidence must be reviewed by a human. An author must then explicitly publish the approved publication; the API binds it to the exact clean manuscript version and approved licence, then queues reader-asset processing. See `docs/PUBLICATION_CATALOGUE.md`.


## Publication management and public catalogue

Author publication editing is available at `/author/publications`; authors can update draft/rejected metadata, attach a privately stored scanned cover, and explicitly publish only after the current clean manuscript version has an effective approved worldwide licence with online-reading permission. Paid publications also require commercial distribution rights.

The public discovery interface is available at `/catalogue`. Catalogue, detail, author and verified publisher endpoints recheck publication status, exact version/licence pointers, licence validity and required rights on the server. Cover files are separate private objects served only through the eligible publication cover endpoint. Publisher profile editing requires an operator-provisioned `PUBLISHER` role, and public publisher pages require administrator verification.

After the database baseline and migrations are ready, seed controlled catalogue categories with `pnpm db:seed-catalogue`. See `docs/PUBLICATION_CATALOGUE.md` for endpoints, workflow invariants and acceptance gaps.


## Protected reader (source implementation; runtime verification pending)

The protected reader is available at `/read/:slug` for publications where the signed-in user has an active entitlement. It delivers private generated PDF page images or EPUB plain text, not the original PDF/EPUB. Every request rechecks account and session validity, entitlement, publication/version/licence pointers and online-reading rights. Reading progress, bookmarks, EPUB highlights and private notes are supported by the API.

After the database baseline is resolved, start a dedicated asset worker with `pnpm reader:worker`. The worker requires Poppler (`pdfinfo` and `pdftoppm`) in its runtime environment. Configure the separate private `S3_BUCKET_READER`; the local MinIO provisioner creates it. See `docs/PROTECTED_READER.md` and `docs/READER_SECURITY.md`. The reader provides deterrence and controlled access; it cannot reliably prevent screenshots, photography, screen recording or every form of copying.


## My Library and entitlement lifecycle (Phase 8 source implementation)

The signed-in reader can use `/library` to view free/admin-granted/legacy entitlements, their status, reading progress, recent bookmarks and access history. Explicitly zero-priced publications can be claimed from their detail page. Paid checkout has a Phase 9 source implementation, but is not live-enabled until sandbox, migration and runtime acceptance pass. The backend provides owner-scoped library/history APIs plus administrator-only grant, suspend, resume and revoke operations. Every transition is recorded in entitlement history, and the protected reader rechecks entitlement expiry on each request. See `docs/MY_LIBRARY_ENTITLEMENTS.md`.

The Phase 8 migration is additive and requires the existing core schema baseline. It has not been applied to a real PostgreSQL database in this environment; generated Prisma Client, clean-install migrations, full tests and production builds remain unverified.


## Payments, orders, royalties and finance (Phase 9 source implementation)

The initial payment adapter supports INR Razorpay Standard Checkout. The amount and currency are read from the server-side publication record; the API creates the provider order; the server validates checkout signatures and independently fetches captured payment state. The signed webhook endpoint durably queues a minimised event in PostgreSQL; run the separate `pnpm payments:worker` process to perform provider lookups and asynchronous settlement. A PURCHASE entitlement is created only after captured payment and fresh publication/licence checks. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` and an explicitly approved `FOLIO_PLATFORM_COMMISSION_BPS` on the API server before sandbox checkout. Never expose secrets to the web app.

Readers can view `/payments/orders`; authors can view `/payments/earnings`. Refund, royalty review and payout-record endpoints are administrator-only. Payouts in this phase are manual external bank transfers recorded with a reference; FOLIO does not initiate bank transfers. Ambiguous provider-order creation is held for reconciliation rather than automatically creating a second provider order. See `docs/PAYMENTS_FINANCE.md` for API routes, configuration, reconciliation and release blockers.

## Digital exchange (Phase 10)

FOLIO includes a licence-gated resale listing and buyer-request workflow. Settlement is deliberately disabled: creating a listing or buyer request does not transfer access or move money. See [`docs/DIGITAL_TRANSFERS.md`](docs/DIGITAL_TRANSFERS.md) for API details, safeguards and the required settlement controls.


## Phase 11: Community & moderation
Verified entitlement-based reviews, public ratings, author responses, reader/user reporting, administrator moderation queue, and audited moderation decisions are included. See `docs/COMMUNITY_MODERATION.md`.


## Notifications worker

Start the durable email outbox worker alongside the API after database migrations and environment setup:

```bash
pnpm notifications:worker
```

The in-app inbox works independently of email delivery. Configure `RESEND_API_KEY` and `RESEND_FROM_EMAIL` to deliver email notifications. Users can disable notification emails without disabling their in-app inbox.


## Administrator workspace (Phase 13)

Users assigned the `ADMINISTRATOR` or `SUPER_ADMINISTRATOR` role can open `/admin` from their account navigation. The workspace provides platform counts, 30-day finance aggregates, a searchable user directory, session-revoking suspension, recent activity and a read-only audit explorer. API authorization is enforced server-side. See `docs/ADMIN_OPERATIONS.md`; this is an operational dashboard, not an accounting system or production-operations substitute.


## Production deployment scaffolding (Phase 14)

Phase 14 adds multi-stage container recipes, a production Compose topology with Caddy TLS termination, PostgreSQL/Redis/MinIO/ClamAV, supervised API workers, CI validation, environment preflight and PostgreSQL backup/restore scripts. Read [`docs/PRODUCTION_HARDENING_DEPLOYMENT.md`](docs/PRODUCTION_HARDENING_DEPLOYMENT.md) before using these files. The repository still has no committed pnpm lockfile or clean initial database baseline, and the container stack has not been run here. **Do not deploy publicly or accept real user content/payments yet.**

> Current status and deployment steps: docs/RELEASE_REPORT.md (verdict: NOT READY).
=======
# Folio
>>>>>>> origin/main
