# Local setup

Needs Node 22, pnpm 10.6, Docker Desktop and, for PDF books, Poppler
(Windows: `winget install oschwartz10612.Poppler` from a normal, non-administrator terminal).

```
pnpm install
pnpm start:local
```

It creates `.env` if missing, starts the Docker services, applies migrations, seeds test data,
creates the storage buckets, builds, and runs the site with the three workers.
The seed prints a random password once. Set `SEED_PASSWORD` in `.env` before the first run to choose it.

Accounts: admin@folio.local, author@folio.local, reader1@folio.local, reader2@folio.local.

If Poppler is not on PATH, set `PDFTOPPM_BIN` and `PDFINFO_BIN` in `.env` to the full `.exe` paths.

## Upgrading your existing database

PowerShell, in C:\Codingthings\FOLIO, with the site and workers stopped. Never use `prisma db push`.

1. Back up first, and check the file is not empty:

```
docker compose up -d postgres
New-Item -ItemType Directory -Force backups
docker compose exec postgres pg_dump -U folio -d folio -Fc -f /tmp/folio.dump
docker compose cp postgres:/tmp/folio.dump backups/folio-before-upgrade.dump
Get-Item backups/folio-before-upgrade.dump
```

2. `pnpm install`, then `pnpm exec prisma migrate status`.

3a. If it shows some migrations as applied and others as pending: `pnpm db:deploy`.

3b. If it shows that none are applied although your tables exist (the database was made with `db push`), stop.
Build a new database from the migrations and copy the data into it. The old one stays untouched.
This path has not been rehearsed; check the copied data before switching.

```
docker compose exec postgres createdb -U folio folio_new
$env:DATABASE_URL = "postgresql://folio:folio_dev_only@localhost:5432/folio_new?schema=public"
pnpm db:deploy
docker compose exec postgres sh -c "pg_dump -U folio -d folio --data-only --disable-triggers --exclude-table=_prisma_migrations -f /tmp/data.sql && psql -U folio -d folio_new -v ON_ERROR_STOP=1 -1 -f /tmp/data.sql"
Remove-Item Env:DATABASE_URL
```

If the copy succeeds, set the database name in `.env` to `folio_new`. If it fails, nothing was copied; keep the error.

4. `pnpm prisma generate`, delete `apps\web\.next`, then `pnpm -r build`.

## End-to-end run with Razorpay test keys

1. In `.env` set:

```
SEED_PASSWORD=<password of the @folio.local accounts>
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=<any long random text>
FOLIO_RESALE_ENABLED=true
```

2. `pnpm start:local`, and wait until ClamAV is ready.
3. In a second PowerShell window in the same folder: `pnpm e2e:razorpay`.
4. Pay three times in the browser page it opens (test card, or UPI `success@razorpay`). Turn on automatic capture in the Razorpay test dashboard.

It writes test books, orders and refunds into the database the site is using. To keep your real data clean,
point `DATABASE_URL` at a separate database first (`docker compose exec postgres createdb -U folio folio_e2e`).
Uploads are limited to 5 per author per hour and one run uses 4, so wait an hour between runs.
The `@folio.local` accounts keep their old password if they already exist; in a new database they take `SEED_PASSWORD`.

## Tests that use a real database

Make an empty database whose name contains "test" (it is wiped on every run):

```
docker compose exec postgres createdb -U folio folio_test
$env:DATABASE_URL = "postgresql://folio:folio_dev_only@localhost:5432/folio_test?schema=public"
pnpm db:deploy
$env:TEST_DATABASE_URL = $env:DATABASE_URL
pnpm --filter @folio/api exec jest --runInBand
Remove-Item Env:DATABASE_URL, Env:TEST_DATABASE_URL
```

## Offline reading

The web offline page needs a production build (`pnpm -r build`, then start), not `pnpm dev`.
Android needs a new development build (`pnpm --filter @folio/mobile android`) because a native library was added.
