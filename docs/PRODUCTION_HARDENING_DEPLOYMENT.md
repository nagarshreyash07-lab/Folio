# Phase 14 — Production hardening and deployment infrastructure

This phase adds deployment scaffolding and operational procedures. It does **not** certify the application as production-ready; the dependency toolchain, schema, migrations, worker contracts and runtime behaviour still require acceptance in a real environment.

## Added

- Multi-stage Node 22 container builds for the NestJS API and Next.js web app; web uses Next standalone output.
- Production Compose topology with PostgreSQL, password-protected Redis, private MinIO, ClamAV, API, web, three supervised worker processes, and Caddy HTTPS reverse proxy.
- Private internal network for data services; only Caddy publishes ports 80/443.
- GitHub Actions validation pipeline for dependency install, Prisma validation/client generation, typecheck, API tests and builds.
- Production environment template and a preflight script that rejects placeholder secrets and non-HTTPS public URLs.
- PostgreSQL custom-format backup and interactive restore scripts. Restore is destructive to the selected target and must be rehearsed on a disposable database first.
- Docker build context exclusions and deployment runbook.

## Required before deployment

1. Resolve dependencies and commit a generated `pnpm-lock.yaml`. CI and both Docker builds now enforce `--frozen-lockfile` and intentionally fail until the lockfile is committed.
2. Generate a clean-install baseline from the current schema using the pinned Prisma CLI. The existing ten migrations are additive and assume earlier core tables; do not prepend a full current-schema baseline while leaving those additive migrations active. Follow the pre-release squash procedure in `docs/PHASE14_REMAINING_WORK.md`.
3. Run `pnpm install --frozen-lockfile`, `pnpm db:validate`, `pnpm db:generate`, API/web typechecks, API tests and both production builds; fix every failure.
4. Apply the squashed baseline to an empty PostgreSQL database with `pnpm db:deploy`, then verify `_prisma_migrations`, run migration tests and seed only required system roles.
4. Create `.env.production` from `ops/.env.production.example`; use unique generated secrets, real HTTPS DNS names, Resend sender verification and Razorpay sandbox credentials initially. Never put secrets in Git.
5. Provision MinIO private buckets and test upload, reader delivery, retention and backup. Configure storage encryption and off-host encrypted backups.
6. Review container image versions, scan images/dependencies, configure host firewall, SSH hardening, TLS/DNS, log retention, alert routing and resource limits.
7. Exercise health endpoints, all three workers, webhook delivery/replay, email retries, account recovery, protected reader, payment/refund and moderation flows.
8. Complete a restore drill on a separate host/database and verify object-store recovery before accepting user content.

## First deployment sequence

```bash
cp ops/.env.production.example .env.production
# Edit .env.production with real values; also export POSTGRES_USER, POSTGRES_PASSWORD,
# POSTGRES_DB, REDIS_PASSWORD, WEB_DOMAIN, API_DOMAIN and NEXT_PUBLIC_API_URL.
node scripts/production-preflight.mjs .env.production

docker compose -f docker-compose.production.yml --env-file .env.production build
docker compose -f docker-compose.production.yml --env-file .env.production up -d postgres redis minio clamav
# Apply schema migrations from a trusted release environment with Prisma CLI installed:
DATABASE_URL='postgresql://...' pnpm db:deploy
docker compose -f docker-compose.production.yml --env-file .env.production up -d
```

The Compose file expects `.env.production` for service environment values and Compose interpolation. Confirm that the app's runtime configuration keys match the final deployment values. The API currently exposes `/api/v1/health/live` and `/api/v1/health/ready`; readiness requires both PostgreSQL and Redis.

## Backup and recovery

```bash
DATABASE_URL='postgresql://...' BACKUP_DIR=./backups scripts/backup-postgres.sh
DATABASE_URL='postgresql://recovery-target/...' scripts/restore-postgres.sh ./backups/folio-YYYYMMDDTHHMMSSZ.dump
```

Backups are not encrypted by these scripts. Encrypt them, transfer off-host, restrict access, set retention, and regularly test restore. Database backup does not include MinIO objects; create a separate versioned/off-site object-store backup plan and test restoring both data planes together.

## Limitations and known gaps

- There is no committed pnpm lockfile yet; CI/Docker install is therefore not reproducible until one is generated and frozen installs are enabled.
- Compose does not configure cloud-managed secrets, object-store replication, automated DB backups, a WAF, central logs, metrics, alert delivery or host-level firewall rules.
- Migration execution is deliberately an explicit release operation, not silently run by every API replica.
- Confirm all worker entrypoints and required environment variables against generated build output before deployment.
- The production compose file and Dockerfiles have not been executed in this environment. Image builds, health checks, migrations, TLS issuance, worker supervision and restore scripts remain unverified at runtime.
