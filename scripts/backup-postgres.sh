#!/usr/bin/env bash
set -Eeuo pipefail
: "${DATABASE_URL:?Set DATABASE_URL to the production PostgreSQL connection string}"
OUT_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$OUT_DIR/folio-${STAMP}.dump"
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl --file="$OUT"
chmod 600 "$OUT"
pg_restore --list "$OUT" >/dev/null
echo "Backup created and archive listing verified: $OUT"
echo "Copy this backup off-host and encrypt it before long-term retention."
