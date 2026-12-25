# FOLIO My Library and Entitlements — Phase 8

## Purpose

Phase 8 adds a user-facing library and a durable lifecycle for reading entitlements. An entitlement represents permission to read a publication inside FOLIO; it is not a copy of, or ownership of, the original manuscript file.

## Entitlement sources

`EntitlementSourceType` records how access was issued:

- `LEGACY` — existing records migrated without a reliable source classification.
- `PURCHASE` — reserved for verified payment/order issuance in Phase 9.
- `FREE_CLAIM` — a reader claims a publication explicitly priced at zero.
- `ADMIN_GRANT` — an authorised administrator grants temporary or permanent access with a reason.
- `TRANSFER` — reserved for the legally gated Phase 10 transfer workflow; no transfer endpoint is enabled.

The existing `(userId, publicationId)` unique constraint prevents duplicate entitlement rows for one user/publication pair. A re-grant updates the existing lifecycle record and preserves its history rather than creating a second row.

## Lifecycle

Supported states are `ACTIVE`, `SUSPENDED`, `REVOKED`, `TRANSFERRED`, and `EXPIRED`.

- A free claim is allowed only when `priceMinor` is exactly zero. `null` is not treated as free.
- The publication must still be published, the creator account active, the referenced manuscript version clean, and the exact published licence/version pointers must agree.
- The licence must be approved, worldwide, in its effective period, and explicitly permit online reading. Paid publications also require commercial-distribution permission.
- An active entitlement may be suspended or revoked by an administrator with an auditable reason.
- A suspended entitlement may be resumed only while its expiry and publication/licence conditions remain valid.
- Expired active and suspended records are materialised as `EXPIRED` when a user's library is loaded. The reader independently checks `expiresAt` on every protected request, so lazy status materialisation does not extend access.
- Transferred entitlements cannot be reclaimed by the previous reader and cannot be restored through an administrative grant.

A scheduled global expiry worker and operational alerts are still required before production. The library read path currently expires up to five batches of 200 due records for that user.

## API routes

All routes require the authenticated FOLIO account session cookie.

Reader routes:

- `GET /api/v1/library` — list the current account's entitlement records, publication details, reading progress and recent bookmarks. Private manuscript keys and bucket names are never included.
- `GET /api/v1/library/:entitlementId/history` — view history only for an entitlement owned by the current account.
- `POST /api/v1/library/free/:publicationId/claim` — idempotently claim a zero-priced publication after server-side publication/licence checks.

Administrative routes require `ADMINISTRATOR` or `SUPER_ADMINISTRATOR` on the backend:

- `POST /api/v1/admin/entitlements/grant` — grant access to an active recipient for a currently eligible published edition; accepts user ID, publication ID, reason and optional future expiry.
- `POST /api/v1/admin/entitlements/:entitlementId/suspend` — suspend active access.
- `POST /api/v1/admin/entitlements/:entitlementId/resume` — restore suspended access only after revalidating the publication and licence.
- `POST /api/v1/admin/entitlements/:entitlementId/revoke` — revoke active or suspended access.

Every successful grant, free claim, suspension, resume, revocation and expiry materialisation writes an `EntitlementHistory` entry. User history responses are owner-scoped.

## Reader integration

The protected reader now includes the entitlement expiry predicate in both reader-session creation and every subsequent reader-session authorisation lookup. A suspended/revoked/expired entitlement cannot continue an already-open reader session. Licence validity and the published version/licence pointers continue to be rechecked on protected requests.

## Web experience

- `/library` shows the user's access records, status filters, progress, recent bookmarks, access reason and history.
- Account navigation links to My Library.
- A zero-priced catalogue detail page can be added to the library through the free-claim API; the client does not create entitlement state locally.
- Paid checkout is intentionally not simulated and remains a Phase 9 task.

## Outstanding production acceptance

- Generate Prisma Client and validate schema/migration against PostgreSQL 16+.
- Apply the complete baseline plus all additive migrations to a clean database; the repository still lacks the clean-install baseline.
- Run API/Jest and Next.js typecheck/build after deterministic dependency installation.
- Add integration tests for concurrent free claims, grant/revoke races, expiry processing, and cross-account history access.
- Add a scheduled expiry worker with monitoring and retry semantics.
- Add payment provider verification before `PURCHASE` source issuance is enabled.
- Keep transfer creation disabled until Phase 10 legal and contractual gates are complete.
