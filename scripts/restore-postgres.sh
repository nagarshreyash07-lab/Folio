#!/usr/bin/env bash
set -Eeuo pipefail
: "${DATABASE_URL:?Set DATABASE_URL to the target PostgreSQL connection string}"
DUMP="${1:?Usage: DATABASE_URL=... scripts/restore-postgres.sh path/to/backup.dump}"
[[ -s "$DUMP" ]] || { echo "Backup file missing or empty: $DUMP" >&2; exit 2; }
pg_restore --list "$DUMP" >/dev/null
echo "WARNING: restore replaces objects in the target database. Confirm this is the intended recovery target."
read -r -p 'Type RESTORE to continue: ' CONFIRM
[[ "$CONFIRM" == RESTORE ]] || { echo 'Restore cancelled.'; exit 1; }
pg_restore --clean --if-exists --no-owner --no-acl --dbname="$DATABASE_URL" "$DUMP"
echo 'Restore command completed. Run application smoke tests and verify row counts before reopening traffic.'
