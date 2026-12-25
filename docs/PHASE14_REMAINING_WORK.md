# FOLIO Phase 14.2 — Completion work and external acceptance gates

This update fixes known deployment-image issues and makes the release checks repeatable. It does not mark Phase 14 complete: a lockfile and a safe clean-install database migration strategy are still absent, and this environment has no package-registry, Docker or PostgreSQL access.

## Changes made in this update

- API runtime image now copies the API workspace's pnpm dependency links as well as the root virtual store. Without both, workspace dependencies such as NestJS may not resolve in the runtime container.
- API runtime image now includes `poppler-utils` for `pdfinfo` and `pdftoppm`, which the protected-reader worker calls to render PDF pages, and `libstdc++` for native modules on Alpine.
- CI and both container builds now require `pnpm-lock.yaml` and use `pnpm install --frozen-lockfile`. They intentionally fail until a real lockfile is generated and committed.
- Web container has a readiness healthcheck and waits for the API to become healthy.
- Added `scripts/phase14-acceptance.sh` to run dependency installation, Prisma validation/client generation, typechecks, API tests, builds, static audit, container builds and migration deployment in a disposable test environment.
- Expanded the dependency-free static audit to check these deployment prerequisites.

## Required next actions in a network-enabled development environment

1. Install the pinned pnpm version with Corepack, run `pnpm install`, review the resulting lockfile, and commit `pnpm-lock.yaml`.
2. Resolve the migration history before generating the baseline. The existing ten migrations are additive and assume core tables/types already exist. A clean baseline generated from the *current* Prisma schema would already contain the additions in those ten migrations, so replaying them afterward would fail with duplicate objects. Do not simply prepend a generated baseline and leave all ten migrations active.
3. Since FOLIO has not been released to production, use the guarded `scripts/create-clean-baseline.sh` procedure to generate one baseline from the current schema with the pinned Prisma CLI and archive the ten historical additive migrations outside `prisma/migrations`. It requires `FOLIO_CONFIRM_PRELAUNCH_MIGRATION_SQUASH=YES`; only set that after confirming there are no deployed databases whose migration history must be preserved. Inspect the generated SQL before applying it.
4. Apply the resulting migration set to a brand-new PostgreSQL database; inspect `_prisma_migrations`; run role/category seeds; verify schema drift with Prisma.
5. Run `scripts/phase14-acceptance.sh` using a disposable DB and Docker daemon. Fix every typecheck, test, build and image failure.
6. Test API/web healthchecks, all three workers, ClamAV INSTREAM, PDF/EPUB ingestion, protected page/chapter delivery, entitlement revocation, email retries, Razorpay sandbox checkout/webhook replay/refund and transfer policy.
7. Test database and MinIO backup/restore together on a separate host. Encrypt backups and move them off-host before any real data is accepted.
8. Complete DNS/TLS, firewall/SSH, secrets, monitoring/alerting, image/dependency scanning and a security review.

## Why the baseline is not fabricated here

The current Prisma schema contains 45 models and 26 enums. The Prisma CLI is not installed in this execution environment, the package registry cannot be reached, and PostgreSQL is unavailable. Hand-writing a migration for this schema would risk silently omitting relations, indexes, enum values, defaults or constraints. The correct approach is to generate the baseline with the exact pinned Prisma version and verify it against a clean database.

## Release status

**Not production-ready.** This is an engineering hardening update, not a deployment certification. Do not accept real users, copyrighted manuscripts or live payments until every gate above has passed.
