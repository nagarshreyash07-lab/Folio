# FOLIO Architecture (initial foundation)

## Architecture style
FOLIO starts as a TypeScript modular monolith with separately deployable background workers. Domain boundaries are maintained in code; microservices are deferred until measurable scale requires extraction.

## Core domains
Identity and access; creator identity; publication catalogue; ingestion and file processing; rights/licensing; protected reader; entitlements; marketplace/orders; payments; royalties; exchange; community; moderation; administration; audit.

## Trust boundaries
- Browser clients are untrusted. They never choose final prices, royalties, permissions or entitlement state.
- Original manuscripts and licence evidence are private objects. No public bucket or permanent public URL is permitted.
- Every reader page request must pass server-side authentication, entitlement, publication and licence checks.
- Workers use separate least-privilege credentials and isolated processing environments.
- Payment state is changed only after provider verification and idempotent processing.

## Initial infrastructure
Next.js web app, NestJS API, PostgreSQL, Prisma, Redis and local MinIO for S3-compatible development. Production storage must use private buckets, encryption, access policies and audit logging.

## Deliberate deferrals
OpenSearch, payment provider integration, OAuth, community messaging and Exchange are not enabled in this foundation. Exchange remains disabled until jurisdiction-specific legal review confirms the intended digital entitlement transfer model.


## Publication visibility gate
Public catalogue delivery is bound to explicit `Publication.publishedVersionId` and `Publication.publishedLicenceId` pointers. The public query path requires the linked original file to be CLEAN and the linked licence to be APPROVED, effective, unexpired, worldwide and permissive of ONLINE_READING. Paid publications additionally require COMMERCIAL_DISTRIBUTION. A new manuscript version does not silently inherit a previously approved licence. Public catalogue payloads must never include original storage keys, bucket names or source manuscript URLs.
