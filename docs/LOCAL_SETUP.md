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

## Existing database (created with `prisma db push`)

Run in PowerShell from C:\Codingthings\FOLIO. Stop the site and workers first.

1. Back up, and confirm the file is not empty:

```
docker compose up -d postgres
New-Item -ItemType Directory -Force backups
docker compose exec postgres pg_dump -U folio -d folio -Fc -f /tmp/folio.dump
docker compose cp postgres:/tmp/folio.dump backups/folio-before-upgrade.dump
Get-Item backups/folio-before-upgrade.dump
```

2. Rehearse on a copy:

```
docker compose exec postgres createdb -U folio folio_rehearsal
docker compose exec postgres pg_restore -U folio -d folio_rehearsal /tmp/folio.dump
$env:DATABASE_URL = "postgresql://folio:folio_dev_only@localhost:5432/folio_rehearsal?schema=public"
pnpm install
pnpm exec prisma db push
pnpm exec prisma migrate resolve --applied 20261226000000_init
pnpm db:deploy
Remove-Item Env:DATABASE_URL
```

3. If every step succeeded, run the same `db push`, `migrate resolve` and `db:deploy` against the real database
(check that `.env` points to it). If your user, password or database name differ, change them above.

Do not add `--accept-data-loss` if `db push` asks for it; stop and check why.
If `db:deploy` fails on the guards migration, existing rows break one of its rules; fix the rows,
run `pnpm exec prisma migrate resolve --rolled-back 20261226000100_guards`, then deploy again.

## End-to-end run with Razorpay test keys

1. In `.env` set:

```
SEED_PASSWORD=<password of the @folio.local accounts>
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=<any long random text>
FOLIO_RESALE_ENABLED=true
FOLIO_RESALE_AUTHOR_ROYALTY_BPS=4000
FOLIO_RESALE_PLATFORM_FEE_BPS=1000
```

2. `pnpm start:local`, and wait until ClamAV is ready.
3. In a second PowerShell window in the same folder: `pnpm e2e:razorpay`.
4. Pay three times in the browser page it opens (test card, or UPI `success@razorpay`). Turn on automatic capture in the Razorpay test dashboard.

It writes test books, orders and refunds into the database the site is using. To keep your real data clean,
point `DATABASE_URL` at a separate database first (`docker compose exec postgres createdb -U folio folio_e2e`).
Uploads are limited to 5 per author per hour and one run uses 4, so wait an hour between runs.
The `@folio.local` accounts keep their old password if they already exist; in a new database they take `SEED_PASSWORD`.
