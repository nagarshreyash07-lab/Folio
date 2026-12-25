#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BASELINE_NAME="20261223000000_folio_initial_baseline"
BASELINE_DIR="prisma/migrations/$BASELINE_NAME"
ARCHIVE_DIR="prisma/migration-history-prebaseline-$(date -u +%Y%m%dT%H%M%SZ)"
TMP_SQL="$(mktemp)"
cleanup() { rm -f "$TMP_SQL"; }
trap cleanup EXIT

if [[ "${FOLIO_CONFIRM_PRELAUNCH_MIGRATION_SQUASH:-}" != "YES" ]]; then
  echo "Refusing to rewrite migration history. Set FOLIO_CONFIRM_PRELAUNCH_MIGRATION_SQUASH=YES only after confirming no deployed database depends on the existing migration history." >&2
  exit 2
fi
if [[ ! -f prisma/schema.prisma || ! -f prisma/migrations/migration_lock.toml ]]; then
  echo "Prisma schema or migration lock is missing." >&2
  exit 2
fi
if [[ -e "$BASELINE_DIR" ]]; then
  echo "Baseline already exists: $BASELINE_DIR" >&2
  exit 2
fi
if ! command -v pnpm >/dev/null 2>&1; then
  echo "pnpm is required. Install dependencies first." >&2
  exit 2
fi

# Generate before moving any history. A failed Prisma invocation leaves the
# existing migration tree untouched.
pnpm exec prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > "$TMP_SQL"
if [[ ! -s "$TMP_SQL" ]] || ! grep -q 'CREATE TABLE' "$TMP_SQL"; then
  echo "Prisma did not produce a plausible initial schema migration; no files were changed." >&2
  exit 2
fi

[[ -s prisma/baseline-supplement.sql ]] || { echo "prisma/baseline-supplement.sql is missing; refusing to drop database constraints." >&2; exit 2; }
cat prisma/baseline-supplement.sql >> "$TMP_SQL"

mkdir -p "$ARCHIVE_DIR"
shopt -s nullglob
for migration in prisma/migrations/*; do
  [[ -d "$migration" ]] || continue
  mv "$migration" "$ARCHIVE_DIR/"
done
mkdir -p "$BASELINE_DIR"
cp "$TMP_SQL" "$BASELINE_DIR/migration.sql"

printf 'Created clean-install baseline: %s/migration.sql\n' "$BASELINE_DIR"
printf 'Archived prior additive migration history: %s\n' "$ARCHIVE_DIR"
printf '\nNext: inspect the generated SQL, then run pnpm db:validate and pnpm db:deploy against a brand-new disposable PostgreSQL database.\n'
printf 'Do not use this squash procedure if any deployed database has already applied the archived migrations.\n'
