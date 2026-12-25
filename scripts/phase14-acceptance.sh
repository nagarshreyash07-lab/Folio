#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

fail() { printf 'BLOCKED: %s\n' "$*" >&2; exit 2; }
command -v node >/dev/null 2>&1 || fail 'Node.js is required.'
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) process.exit(1)' || fail 'Node.js 22 or newer is required.'
command -v pnpm >/dev/null 2>&1 || fail 'pnpm 10.6.0 is required; enable Corepack and prepare the pinned version.'
command -v docker >/dev/null 2>&1 || fail 'Docker is required for container acceptance.'
test -f pnpm-lock.yaml || fail 'pnpm-lock.yaml is missing. Run pnpm install in a network-enabled environment and commit the generated lockfile.'
test -f prisma/migrations/migration_lock.toml || fail 'Prisma migration lock is missing.'

printf '\n[1/8] Reproducible dependency install\n'
pnpm install --frozen-lockfile
printf '\n[2/8] Prisma schema validation and client generation\n'
pnpm db:validate
pnpm db:generate
printf '\n[3/8] Typechecks\n'
pnpm typecheck
printf '\n[4/8] API tests\n'
pnpm --filter @folio/api test -- --passWithNoTests
printf '\n[5/8] Production builds\n'
pnpm build
printf '\n[6/8] Static operations audit\n'
pnpm ops:audit
printf '\n[7/8] Production container builds\n'
docker compose -f docker-compose.production.yml --env-file .env.production build
printf '\n[8/8] Database migration deployment\n'
: "${DATABASE_URL:?Set DATABASE_URL to a disposable, empty PostgreSQL database}"
pnpm db:deploy
printf '\nAcceptance commands completed. This script does not perform browser E2E, payment-provider, email-delivery, backup/restore, TLS or security penetration acceptance.\n'
