# FOLIO Protected Reader — Phase 7

## Scope implemented

Phase 7 adds a protected in-browser reading path for published PDF and EPUB editions. Original files remain in the private originals bucket. The browser receives only server-derived assets from the separate private reader bucket.

### Processing lifecycle

1. The author publishes an already-approved manuscript. The publication transaction writes a `ReaderAssetJob` for the exact published version.
2. A separate worker process claims jobs through PostgreSQL `FOR UPDATE SKIP LOCKED`. Stale processing locks can be reclaimed after 30 minutes. Each job has up to five attempts.
3. The worker rechecks that the publication still points at the version and an effective approved worldwide online-reading licence, and that the original file is malware-clean.
4. The worker reads the original object from the private originals bucket and verifies the original SHA-256 against both `PublicationFile` and `PublicationVersion` records.
5. PDF editions are rendered one page at a time to bounded PNG assets using Poppler (`pdfinfo`, `pdftoppm`), with a cumulative byte cap applied while pages are rendered. EPUB package/spine resources are extracted without writing archive paths to disk; HTML/XHTML is converted to plain text after removing active/embedded content, with per-document, archive-wide and final derived-text caps.
6. Derived assets are uploaded into the private reader bucket under opaque, version-scoped keys. Database asset rows become visible only after all generated assets have been uploaded and the publication/version is rechecked in a serializable transaction.
7. A failed processing attempt is retried up to five times. Failed or partial content is never exposed through the API. Partial object cleanup is attempted; crash-interrupted uploads may require a periodic orphan sweep.

### Start the reader worker

After the repository's clean-install migration baseline and dependency installation are complete:

```bash
pnpm install
pnpm db:generate
pnpm --filter @folio/api build
pnpm reader:worker
```

The worker is a separate long-running process. In production, run it in a restricted container with low privileges, memory/CPU limits, no unnecessary network egress, a read-only application filesystem, and only the required database/object-store credentials. The worker expects Poppler utilities available in `PATH` or configured through `PDFINFO_BIN` and `PDFTOPPM_BIN`.

Relevant environment variables:

- `S3_BUCKET_ORIGINALS` — private source-file bucket.
- `S3_BUCKET_READER` — separate private derived-asset bucket.
- `PDFINFO_BIN` / `PDFTOPPM_BIN` — Poppler executables.
- `READER_MAX_PAGES` — upper PDF page count, default 1200 and hard-capped at 2000.
- `READER_MAX_DERIVED_MB` — upper generated-asset volume, default 300 MB and bounded to 25–1000 MB.
- `SESSION_SECRET` — HMAC key used for privacy-preserving client IP hashes.
- `REDIS_URL` — required for the reader content rate limiter.

Both object-store buckets must be private. `scripts/provision-local-minio.sh` creates the local originals and reader buckets and disables anonymous access.

## Reader authorization invariants

Every asset, progress, bookmark, highlight and note request must satisfy all of the following at request time:

- An active authenticated FOLIO account session belongs to the requesting user.
- A separate reader token is supplied in `X-Folio-Reader-Token`; only its SHA-256 hash is stored.
- The reader session is active, not expired, and bound to the same authenticated account session.
- The publication remains `PUBLISHED` and its current published version/licence pointers still match the values bound into the reader session.
- The creator account is active and the original manuscript remains marked `CLEAN`.
- The published licence remains `APPROVED`, worldwide, currently effective and explicitly permits `ONLINE_READING`; paid publications must also retain `COMMERCIAL_DISTRIBUTION`.
- The user's entitlement for the publication remains `ACTIVE` and not revoked.
- The requested derived asset belongs to the exact version bound to the reading session.

Reader sessions expire after 30 minutes of inactivity and have an 8-hour absolute maximum. A user may have up to three active reader sessions. Each content request refreshes activity/idle expiry. Revoking the underlying account session prevents further reader access even if the separate reader token is still present.

The private reader access token is returned only at session creation and should remain in browser memory. It must not be persisted to localStorage, sessionStorage, URLs, analytics or logs.

## API routes

All routes require the FOLIO account session cookie. Routes that operate on a reader session also require `X-Folio-Reader-Token`.

- `POST /api/v1/reader/sessions` — create an authorised reader session for `{ "publicationId": "..." }`.
- `GET /api/v1/reader/sessions/:sessionId/assets/:sequence` — read one derived PDF page image or EPUB chapter text.
- `POST /api/v1/reader/sessions/:sessionId/progress` — save sequence and progress basis points (0–10000).
- `GET /api/v1/reader/sessions/:sessionId/annotations` — list the user's bookmarks, highlights and notes for this exact publication version.
- `POST /api/v1/reader/sessions/:sessionId/bookmarks` — save a bookmark.
- `POST /api/v1/reader/sessions/:sessionId/highlights` — save an EPUB text highlight after server-side passage/offset verification.
- `POST /api/v1/reader/sessions/:sessionId/notes` — save a private reading note.
- `DELETE /api/v1/reader/sessions/:sessionId` — revoke a reader session.

The reading UI is `/read/:slug`; publication detail pages link to it. The reader uses in-memory access tokens, no-store fetches, private page images/plain text, navigation, progress, bookmarks, EPUB text highlighting and notes.

## Security limits and explicit caveats

- Browser delivery cannot prevent screenshots, external camera photography, screen recording, memory capture or every form of copying. Watermarks and access checks are deterrence and traceability controls, not DRM guarantees.
- The current watermark is rendered in the reader UI and includes a per-session code. It is not burned into the stored page images. A determined user with control of their browser may remove a CSS overlay.
- PDF support requires Poppler in the separate worker environment. Encrypted/corrupt files, missing utilities, resource-limit failures or failed conversion jobs stay unreadable.
- EPUB content is currently rendered as plain text to avoid exposing or executing publisher-supplied XHTML, scripts, styles, SVG and embedded objects. Rich typographic EPUB rendering is a later controlled-rendering task.
- No OCR is performed on scanned/image-only PDFs. Such editions may render visually but do not have selectable text/highlight support.
- Reader rate limiting currently uses a Redis fixed window (120 session-scoped requests/minute); Redis failure must fail closed. Configure trusted proxy handling before using IP-aware controls in production.
- Derived-asset orphan sweeping, formal content retention policies, page-level watermark burn-in, production worker sandboxing, security review and end-to-end tests remain launch requirements.
- Entitlements are required but payment/order issuance is not yet implemented; the next phase provides the My Library and entitlement lifecycle. Until then, a reader without an existing active entitlement is correctly denied.
