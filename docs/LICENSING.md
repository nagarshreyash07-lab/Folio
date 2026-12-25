# FOLIO licensing and rights-review controls

## Non-negotiable invariants

1. Uploading a manuscript is not evidence of copyright ownership.
2. A publication requires a human-approved, effective licence before it may be published or distributed.
3. Rights are granular and must be explicitly declared. Missing rights are not interpreted as permission.
4. Online reading and commercial distribution are independent permissions. A paid publication requires both to be expressly authorised.
5. Download, printing, offline access, redistribution, resale and ownership transfer are separate rights. A positive declaration does not automatically enable a product feature; platform policy and legal review can impose stricter limits. In particular, FOLIO does not provide ordinary original-file downloads or printing merely because those rights are declared.
6. Missing, pending, needs-changes, rejected, expired, suspended, revoked or ambiguous rights fail closed.
7. Evidence is private, malware-scanned before inspection, and available only to the rights-holder/creator and authorised non-conflicted reviewers.
8. AI may assist extraction or anomaly detection but cannot establish ownership or issue final clearance.
9. A review decision is an internal platform decision, not a legal guarantee that the rights-holder owns the work.
10. Licence revocation or expiry suspends the publication. Existing customer entitlements and financial history must be handled through a separately reviewed customer-support/legal workflow; this phase does not silently delete them.

## Application lifecycle

`DRAFT → PENDING → UNDER_REVIEW → APPROVED / NEEDS_CHANGES / REJECTED`

Approved licences may later become `EXPIRED`, `SUSPENDED` or `REVOKED`.

Authors may edit only DRAFT applications. A requested change or rejected application can be resubmitted as a new version. Each application is tied to the exact `PublicationVersion` that was reviewed; if the manuscript version changes or is no longer malware-clean, submission/approval is blocked.

## Required declaration

The author must identify the rights-holder, state the basis of their authority, specify any source reference, declare effective and expiry dates, define worldwide or country-specific territory, and provide one explicit boolean decision for every `LicenceRightType`.

For a paid publication, `COMMERCIAL_DISTRIBUTION` must be allowed. For every FOLIO publication, `ONLINE_READING` must be allowed. All rights must be supplied exactly once; omitted values never default to allowed.

## Evidence handling

Evidence upload accepts PDF, PNG and JPEG up to 20 MB. The server checks magic bytes and extension, computes SHA-256, stores under an opaque private object key, and scans with ClamAV. Only `CLEAN` evidence can be submitted or inspected. Unavailable, failed or infected scans remain quarantined/non-reviewable. Evidence content is streamed only through an authenticated, authorised attachment endpoint with `private, no-store` and `nosniff` response headers; no public or signed object URL is generated. Uploads are re-checked against draft state after scanning before the database record is created. Evidence upload is audited.

## Reviewer controls

Only users assigned `REVIEWER`, `ADMINISTRATOR` or `SUPER_ADMINISTRATOR` may see the queue. A reviewer must claim a pending application before deciding it. Claims are atomic; only the assigned reviewer may decide. The creator and rights-holder are blocked from reviewing their own application. Decisions include a reason visible to the author and separate internal notes. Decisions, claims, submissions, revocations and expiry processing create audit entries.

Draft creation/editing, evidence-record creation, submission and review decisions use serializable transactions. Submission and approval re-check the exact current manuscript version and clean evidence inside the transaction. The audit hash sequence is serialized with a PostgreSQL transaction-level advisory lock (via a row-returning query) to prevent concurrent writers from forking the sequence. This is application-level tamper evidence, not an immutable/WORM audit store; production should additionally restrict database mutation privileges and export logs to separately controlled storage.

## System role provisioning

Run `pnpm db:seed-roles` after Prisma Client generation and database setup. The script creates/updates role definitions only and does not assign privileged roles.

Reviewer/administrator assignment must be performed by a controlled operator process. Example SQL after confirming the user's identity out of band:

```sql
INSERT INTO "UserRole" ("userId", "roleId")
SELECT u."id", r."id"
FROM "User" u CROSS JOIN "Role" r
WHERE lower(u."email") = lower('reviewer@example.com')
  AND r."name" = 'REVIEWER'
ON CONFLICT ("userId", "roleId") DO NOTHING;
```

Do not expose self-service reviewer or administrator assignment. Production bootstrap of the first super-administrator must use a separately approved, audited operator procedure.

## Outstanding before launch

- Generate a complete clean-install baseline migration and validate all migrations on an empty PostgreSQL database.
- Run Prisma validation/client generation, API/web typechecks, Jest, integration and browser tests.
- Verify MinIO/S3 bucket privacy and ClamAV clean/infected/unavailable/timeout cases.
- Add a scheduled expiry worker, evidence retention/cleanup policy and durable rescan/retry queue.
- Add legal reviewer guidance, conflicts disclosure, two-person review for high-risk rights, appeal/re-review controls and jurisdiction-specific policy review.
- Add formal administrator provisioning workflow and stronger audit export/immutability controls.
- Do not describe the platform as legally compliant or ownership-verified solely because these technical workflows exist.
