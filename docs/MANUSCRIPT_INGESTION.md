# FOLIO manuscript ingestion — Phase 4

## Implemented source workflow

1. An authenticated account with the `AUTHOR` role uploads one PDF or EPUB using `POST /api/v1/manuscripts`.
2. The API enforces a 50 MB limit and a Redis-backed upload rate limit (5 uploads per hour per account; 15 per hour per IP key).
3. The API checks the extension against file content. PDF content must contain a `%PDF-` signature near the beginning. EPUB content must be a ZIP archive with an uncompressed `mimetype` entry containing `application/epub+zip` and a `META-INF/container.xml` entry containing container/rootfile markers.
4. The API calculates SHA-256 and writes bytes to the configured private S3-compatible originals bucket under a random `quarantine/` key. It does not create a public URL or object ACL.
5. If ClamAV is configured, the API scans through clamd's INSTREAM protocol. A clean scan promotes the object from the `quarantine/` prefix to the private `originals/` prefix and becomes `CLEAN`; a detection becomes `INFECTED`; scanner errors become `FAILED`. If ClamAV is not configured in development, the file remains `UPLOADED` and unapproved.
6. A DRAFT publication, file record and version record are created in one Prisma transaction. If the database transaction fails, the API attempts to delete the stored object.
7. `GET /api/v1/manuscripts/me` returns only records owned by the authenticated author and intentionally omits bucket names and object keys.

## Security boundary

- Original manuscripts are stored in a private S3-compatible bucket only.
- The upload endpoint never returns the object storage key, bucket, signed URL or original bytes.
- No public file-serving or download endpoint exists.
- Every upload remains a DRAFT; uploading does not prove ownership, grant licence rights, or publish the work.
- Files that have not scanned cleanly remain in an unapproved state and must not be processed for public reading.
- Frontend validation is convenience only; the backend performs content validation.
- EPUB structural checks cap the archive at 10,000 entries and 500 MiB declared uncompressed size; metadata entries have stricter limits.

## Required local configuration

Set these environment variables using private development credentials:

```env
S3_ENDPOINT=http://localhost:9000
S3_REGION=us-east-1
S3_BUCKET_ORIGINALS=folio-originals-private
S3_ACCESS_KEY_ID=folio_local
S3_SECRET_ACCESS_KEY=replace_this_local_password
S3_FORCE_PATH_STYLE=true
CLAMAV_HOST=localhost # leave blank in local development until a clamd daemon is running
CLAMAV_PORT=3310
CLAMAV_TIMEOUT_MS=30000
```

Create the bucket and make it private using MinIO Client (`mc`) or the equivalent S3 administration tooling. Example with `mc`:

```sh
mc alias set folio-local http://localhost:9000 folio_local replace_this_local_password
mc mb --ignore-existing folio-local/folio-originals-private
mc anonymous set none folio-local/folio-originals-private
```

Provision local private buckets with `sh scripts/provision-local-minio.sh` after installing MinIO Client, then configure a reachable ClamAV `clamd` daemon. The API will not claim a manuscript is clean without a successful scanner response. Leave `CLAMAV_HOST` blank for local development without a scanner; uploads will remain `UPLOADED`. In production, `CLAMAV_HOST` is mandatory at API startup.

## Database migration

The additive migration adds nullable `PublicationFile.uploadedById`, its index and foreign key. It is nullable to preserve any legacy file records during migration. New manuscript uploads always populate it. The repository still needs a complete baseline migration generated from the full Prisma schema before a clean database can be deployed; this additive migration alone is not a fresh-install baseline.

## Not yet implemented / acceptance gaps

- A durable background queue and isolated document-conversion workers.
- Asynchronous retry/re-scan of uploads left `UPLOADED` when a scanner is unavailable.
- S3 bucket provisioning automation, lifecycle/retention policies and production encryption/key-management review.
- Malware scanner deployment, resource isolation and operational monitoring.
- File decompression/conversion sandboxing and reader asset generation.
- Formal ownership declarations, rights evidence and human review (Phase 5).
- Runtime integration tests against real MinIO, ClamAV and PostgreSQL.

Do not describe Phase 4 as fully accepted until those runtime and operational checks pass.
