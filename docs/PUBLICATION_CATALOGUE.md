# FOLIO Publication Management and Catalogue (Phase 6)

## Scope delivered in source

- Author-owned publication metadata editing for `DRAFT` and `REJECTED` records only.
- ISBN, edition, publication date, language, minor-unit price, currency, categories and tags.
- Curated category seed data and author-assigned controlled categories.
- Author-uploaded PNG/JPEG/WebP covers (5 MB maximum), actual signature checks, ClamAV scanning and private S3-compatible storage.
- Explicit publishing action for `APPROVED` publications only.
- Publish transaction binds a publication to the exact current clean `PublicationVersion` and exact effective approved worldwide `LicenceRecord`.
- Publishing requires `ONLINE_READING`; paid publications additionally require `COMMERCIAL_DISTRIBUTION`.
- Public catalogue search, category/language filtering, title/recent/featured sorting, pagination, detail pages, author pages and verified publisher pages.
- Administrator feature/unfeature control and publisher-profile verification controls with chained audit entries.

## Public visibility rules

Every public catalogue/list/detail/cover query rechecks all of the following server-side:

1. `Publication.status = PUBLISHED`.
2. A non-null `publishedVersion` pointer whose original file is `CLEAN`.
3. A non-null `publishedLicence` pointer whose status is `APPROVED`.
4. The linked licence is worldwide, currently effective and not expired.
5. The linked licence explicitly allows `ONLINE_READING`.
6. Authors must set an explicit price before publishing (`0` means free); paid publications additionally require a valid three-letter currency code and `COMMERCIAL_DISTRIBUTION`.
7. A linked publisher profile, where present, must be verified.

The public API never selects or serializes original storage keys, bucket names, private evidence, manuscript paths or direct original-file URLs. The public cover endpoint returns only the separately uploaded cover asset after the publication passes the same catalogue gate.

## Important lifecycle behaviour

- Publication details are editable only while draft or rejected. Editing an approved or published record is rejected; a future edition/version workflow will need to create a new reviewable version rather than mutate a live record.
- A publication is not made public automatically when a reviewer approves its licence. The author must invoke the explicit publish endpoint.
- If a publisher profile is unverified, public publisher pages are hidden. Unverifying a publisher suspends its currently published publications and removes their featured flag; verification does not silently republish them.
- Resale and ownership transfer remain disabled. This phase does not grant reader entitlements or payments.
- Publisher profile API access requires the `PUBLISHER` role. This role is not self-assignable; an operator must provision it after their publisher verification procedure.

## Endpoints

### Author (authenticated, `AUTHOR` role)

- `GET /api/v1/publications/me`
- `PATCH /api/v1/publications/:publicationId`
- `POST /api/v1/publications/:publicationId/cover`
- `GET /api/v1/publications/:publicationId/cover` (owner-only private cover preview)
- `POST /api/v1/admin/publications/:publicationId/publish` (administrators only)

### Public

- `GET /api/v1/catalogue`
- `GET /api/v1/catalogue/categories`
- `GET /api/v1/catalogue/:slug`
- `GET /api/v1/catalogue/:slug/cover`
- `GET /api/v1/authors/:authorId`
- `GET /api/v1/publishers/:slug`

### Publisher (authenticated, operator-provisioned `PUBLISHER` role)

- `GET /api/v1/publisher/profile/me`
- `PUT /api/v1/publisher/profile/me`

### Administrator

- `POST /api/v1/admin/publications/:publicationId/feature` with `{ "featured": true|false }`
- `POST /api/v1/admin/publishers/:profileId/verify`
- `POST /api/v1/admin/publishers/:profileId/unverify`

Catalogue query parameters: `q`, `category`, `language`, `sort=recent|title|featured`, `page`, and `pageSize` (maximum 48).

## Database migration and seed

Migration: `20261224000004_publication_catalogue`.

Seed controlled catalogue categories after applying migrations:

```bash
pnpm db:seed-catalogue
```

This migration is additive and assumes the earlier core schema and previous additive migrations have already been applied. It does not solve the outstanding missing clean-install baseline migration.

## Acceptance gaps

Source code and unit test cases are present, but the following must be executed before production use:

- `pnpm db:validate`, Prisma Client generation and migration application against a clean PostgreSQL database.
- API/web semantic TypeScript checks, Jest, lint and Next production build.
- E2E testing of author metadata edit → licence submission/review → explicit publish → catalogue visibility.
- Concurrent publish/review/expiry tests.
- MinIO private bucket tests for cover storage and cleanup.
- ClamAV clean/infected/unavailable/timeout cover tests.
- Browser testing of mobile catalogue, author pages and publisher pages.
- Image decode/re-encode and thumbnail generation should be added before serving untrusted cover images at high scale.
- Legal review of author/publisher contracts, book metadata claims, cover image rights and the rights-review policy.
