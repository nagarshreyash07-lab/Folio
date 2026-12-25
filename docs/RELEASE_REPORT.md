# FOLIO release report, 24 December 2026

## Verdict: NOT READY
The project cannot yet be installed or its database created from empty. No build, migration, container or integration test has been run.

## Environment limits
No package registry access, PostgreSQL, Redis or Docker. Node 22 and a global TypeScript 6 (project pins 5.8.3) only.

## Audit scope
Reviewed: resale, payments, refunds, reader access, entitlement policy, schema (relevant models), deployment files, ops scripts.
NOT reviewed line by line: authentication, uploads/scanning, object storage, licensing, publications, community, admin, notifications, most web pages. This is not a complete security audit.

## Already present (source only, unverified)
Auth, profiles/author role, manuscript upload and scanning, licence review, catalogue, protected reader, entitlements, Razorpay checkout/webhooks/refunds/royalties/payouts, reviews, notifications, admin, Docker/Compose/CI.

## Fixed
- Public resale listing query used a Prisma relation that does not exist.
- A buyer request locked a listing permanently; removed in favour of a timed paid reservation.
- Expired listings blocked relisting.
- Free or admin-granted copies could be listed for resale.
- A previous owner (TRANSFERRED) was blocked from buying the book again.
- Payment and notification workers and ClamAV had no outbound network.
- Baseline script would have dropped all check constraints, the partial unique index and relation-less foreign keys.
- No migration step or role seeding in Compose; no first-administrator script; no log rotation; openssl missing for Prisma on Alpine.

## Added
Resale checkout and settlement, seller-proceeds ledger, refund guards, exchange page, library resell/withdraw, migration `20261224130000_resale_settlement`. See DIGITAL_TRANSFERS.md.

## Tests actually run
- 27 passed, 0 failed: resale settlement (in-memory fake database), payment math, payment state, entitlement policy, using `scripts/run-pure-specs.cjs`, NOT Jest.
- 137 TS/TSX files: no syntax errors. Filtered type errors identical before and after (weak check: dependencies absent).
- Static audit: 2 blockers (lockfile, database baseline).
These do not test SQL, constraints, concurrency, HTTP, Razorpay or the browser.

## Release checklist
| Item | Status |
|---|---|
| Clean install / lockfile | BLOCKED (registry) |
| Empty database initialisation | FAIL (no baseline migration) |
| Upgrade migration | BLOCKED |
| Prisma validate/generate | BLOCKED |
| API and web typecheck/build | BLOCKED |
| Jest suite | BLOCKED |
| Pure-logic specs | PASS |
| Integration, auth, permission, upload, reader, E2E tests | BLOCKED |
| Razorpay sandbox, webhook replay | BLOCKED |
| Resale concurrency on PostgreSQL | BLOCKED |
| Seller revocation | PASS in fake-database test only |
| Commission records | PASS in fake-database test only for resale |
| Workers, storage, backup/restore, deployment | BLOCKED |
| Dependency and container scans | BLOCKED |
| Full security audit | FAIL (not completed) |
| Offline reading | NOT APPLICABLE (not built) |
| UI/accessibility review | FAIL (not done) |

## Known limitations
- A checkout stuck in PROVIDER_ERROR blocks a new purchase of that book until handled manually.
- Compose gives the application the MinIO root credentials; create a least-privilege user.
- Screenshots and recording cannot be prevented in a browser.
- No MFA, chargeback handling, monitoring or alerting.
- Web image and migrations are untested; Caddy/TLS untested.

## External requirements before launch in India
Confirm each with a qualified professional: business registration, GST (including marketplace TCS), TDS on seller/author payouts, Razorpay KYC and marketplace settlement approval, copyright and intermediary obligations (IT Rules, grievance officer), data protection (DPDP Act), refund and terms policies.

# Deployment guide (commands not yet executed)

## A. On a development machine with network (once)
```
corepack enable && corepack prepare pnpm@10.6.0 --activate
pnpm install                      # creates pnpm-lock.yaml
FOLIO_CONFIRM_PRELAUNCH_MIGRATION_SQUASH=YES pnpm db:baseline   # only if no database was ever deployed
pnpm db:validate && pnpm db:generate && pnpm typecheck && pnpm --filter @folio/api test && pnpm build
DATABASE_URL=postgresql://... pnpm db:deploy   # against an empty disposable database
git add pnpm-lock.yaml prisma && git commit -m "lockfile and baseline"
```
Fix every failure before continuing.

## B. Server
Ubuntu LTS, 4 vCPU / 8 GB RAM suggested (ClamAV is memory hungry), Docker Engine with Compose. DNS A records for WEB_DOMAIN and API_DOMAIN. Firewall: allow 22 (restricted), 80, 443.
```
cp ops/.env.production.example .env.production && chmod 600 .env.production
openssl rand -hex 32    # one each for POSTGRES_PASSWORD, REDIS_PASSWORD, S3_SECRET_ACCESS_KEY, SESSION_SECRET
# edit .env.production: domains, Resend, Razorpay TEST keys, FOLIO_PLATFORM_COMMISSION_BPS
C="docker compose --env-file .env.production -f docker-compose.production.yml"
$C up -d --build        # the migrate service applies migrations and seeds roles
$C ps && curl -fsS https://API_DOMAIN/api/v1/health/ready
# register and verify your account in the browser, then:
$C run --rm api node scripts/grant-super-admin.cjs you@example.com
```
Razorpay webhook URL: `https://API_DOMAIN/api/v1/payments/webhooks/razorpay`.

## C. Backup and restore
The database is not published to the host, so run inside the container:
```
$C exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > folio-$(date +%F).dump
$C exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < folio-DATE.dump
$C stop api payments-worker reader-assets-worker notifications-worker minio
docker run --rm -v PROJECT_folio_minio:/data:ro -v "$PWD":/out alpine tar czf /out/minio-$(date +%F).tgz -C /data .
$C up -d
```
Find the volume name with `docker volume ls`. Encrypt both archives, copy them off the server, and rehearse restore on a separate host.

## D. Update and rollback
Back up, tag the current commit, then `git pull && $C up -d --build`. To roll back code, check out the previous tag and rebuild. Migrations are forward-only: if a migration must be undone, restore the pre-update backup.
