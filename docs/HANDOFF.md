# Handoff, 1 January 2027 (trust this over older sections below)

## Implemented and tested (API tests incl. real PostgreSQL)
- Fixed: every resale checkout failed a database check (buyer share left out).
- New sale split 10% Folio / 90% author. Earnings totals cover all royalties.
- Stale unpaid orders are replaced after a price or terms change; late payments settle; a second payment for an owned book is flagged, with no royalty.
- Administrators cannot refund, approve, pay out or decide disputes for themselves.
- Coin withdrawals: request, ledger, approve, paid, failed, reject, cancel. Both coin sources are OFF.
- Resale rates come from the FOLIO_SPLIT_* values; the real platform rate is recorded.
- Offline licences (7 days, AES-256-GCM per licence), disputes, activity signals, ownership records.

## Checked in headless Chromium (storage stubbed)
Sign in, save offline, ciphertext and non-exportable keys, read with network off, deletion after revocation,
coin setting, withdrawal request to paid, ownership search, old-address redirects.

## Partial or not tested
- Android offline reading: typechecks and bundles only. Never run on a device.
- Web sign-out wiping downloads: written; the browser test step did not complete.
- Offline, opening other web pages may show a cached page instead of redirecting to /offline. Go to /offline.
- Offline reader: bookmarks and notes only, no drawing or highlighting.
- Dispute button, refund and payout dialogs, message and reader-notes dialogs: build only.
- The database-copy upgrade path in LOCAL_SETUP.md: not rehearsed.
- Razorpay, object storage, ClamAV, email: not run. `pnpm e2e:razorpay` needs your test keys.

## Owner decisions (unchanged in code)
Withdrawable coins; fully refunded resale (today: buyer loses the book, coins are taken back where unspent, seller does not get the book back); maximum resales per copy (no platform limit).

## Choices made that you can change
Spending counts against non-withdrawable coins first. Payouts go to a UPI ID. Offline needs the licence's offline right. No cap on offline devices.

## Notes
Orders created before this change keep their old split. Changing SESSION_SECRET makes devices download again.

---

# Status (27 Dec 2026, merge and Android pass)

Read docs/ANDROID_RELEASE.md for commands. The app is NOT release-ready: no APK built, nothing run on a device.

## Done
- Merged the Android branch (made from the older verified zip) with the 26 Dec permissions/navigation pass. No conflicts.
- Fixed: tab taps would crash (`navigation` no longer passed to the tab bar); invalid `expo-screen-capture` config plugin stopped every Android build; unpinned dependencies; 3 type errors; web typecheck broken by a second copy of `@types/react` (now one, by override); a saved gift/purchase key was never cleared (a later gift could report success and send nothing); Android backup could copy reading notes off the device; a revoked login left the app looking signed in.
- Added: `POST /payments/orders/:id/sync` (recover a paid order from Razorpay's records) with tests; app recovery on start and "Check payment"; pinch zoom, swipe, page slider, EPUB paragraph highlight, marks list, note autosave, one automatic session reopen; Library Books/Resales/Gifts; coin use at checkout; resale price in rupees; notification links; tablet width limit.

## Tested (Linux sandbox)
- typecheck (api, web, mobile), production build, API 121 tests in 24 suites, mobile 17 unit tests.
- Android JavaScript bundle (`expo export`) and native project generation (`expo prebuild`, throwaway package name).
- End-to-end script 76/76 and an Android-style API smoke test. Stand-ins: fake Razorpay, fake ClamAV, s3rver, engine-less Prisma client.

## Not tested
- Gradle build, APK, any phone or tablet: every app screen and gesture is untested in use. react-native-razorpay 3.0.0 on this React Native version is unproven.
- Real Razorpay keys, webhooks, Windows, existing database, pages in a browser.

## Known gaps
- The app cannot write reviews or report a review, and has no author tools (use the website).
- EPUB highlighting is per paragraph, not per word selection. Notes do not sync between devices (by design).
- Recovery needs a sign-in or "Check payment"; without webhooks, an order is not settled while the app and site are closed.

## Owner decisions
- Android package name. Signing key custody (EAS or your own). Developer account type.
- Still open from before: 85/15 split; refunded resale does not return the book to the seller; admins can act on their own money.

# Previous pass (26 Dec 2026, permissions and navigation pass)

## Fixed
- **Every checkout without coins returned 500** ("Coin amount must be positive"), for new and resale purchases. Fixed in `coin-redemption.ts`, with tests.
- Authors could buy their own book and leave a verified review. Now refused, with a test.

## Done
- Permission audit for roles and ownership: code read of the controllers and services, plus cross-account checks inside the end-to-end script.
- `pnpm e2e:razorpay` (docs/LOCAL_SETUP.md).
- Navigation: `/author/books` hub, library tabs with `/me/library/gifts`, wallet tabs, `/admin/refunds`, `/admin/reports`.

## Tested (Linux sandbox)
- typecheck, build, 106 tests in 20 suites.
- End-to-end script: 78 of 78 on an empty database. It ran with STAND-INS: a fake Razorpay (and a bot paying), fake ClamAV, s3rver instead of MinIO, and Prisma's engine-less client with a pg adapter. Real: PostgreSQL, Redis, Poppler, API, reader worker.

## NOT tested
- Real Razorpay test keys, webhooks, partial refunds, real payouts.
- Windows, PowerShell, `start:local`, the existing database, MinIO, ClamAV, email, the normal Prisma engine.
- Any page in a browser, including the new ones (build only).

## Open for the owner
- New book and gift split is still Folio 85 / author 15. Confirm.
- UI feedback was left blank.
- Full refund of a resale removes the buyer's copy, claws back coins, and does NOT return the book to the seller. Intended?
- An administrator can refund, approve royalty and grant books for their own account. Publishing and rights review block this; finance does not. Block it too if there is more than one administrator.
- Smaller: some routes give 500 instead of 400 for a malformed id; unused bookmark/highlight/note database methods remain in `reader.service.ts` (no route reaches them; remove them with the tables in a migration).
- No disputes model exists, so there is no disputes screen. User management stays on `/admin`.

## Next, in order
1. Run start:local, upgrade the existing database, run the end-to-end script with test keys.
2. UI: redesign of main pages, replace browser prompt/confirm dialogs, loading/empty/error states, keyboard, phone, contrast.
3. Community: profile photo, privacy settings, faster updates.
4. Release: docs/LAUNCH_CHECKLIST.md.

# Previous pass (verification)

## Verified (Linux, Node 22, PostgreSQL 16, Redis; Prisma 6.19 engines built from source)
- pnpm install, db:generate, typecheck, build: pass.
- Jest: 18 suites, 102 tests pass.
- All three migrations apply to an empty database; `migrate diff` shows no drift.
- Upgrade steps (db push, resolve init, deploy) work on a database made from the CURRENT schema.
- db:seed works. API boots; login works. Workers were started for a few seconds only.
- 124 routes called with no login: private routes return 401/403. A reader login gets 403 on the 4 admin/review routes tried.

## Fixed in this pass
- `.gitignore` had `*.sql`, so migrations were never committed. Added an exception.
- Init migration failed on an empty database (`TEXT[] DEFAULT '[]'`). Edited in place because it could not have applied anywhere.
- `GET /authors/:authorId` returned 500 for a non-UUID id; now 400.

## NOT verified
- `pnpm start:local` itself (no Docker), Windows/PowerShell, the owner's existing database.
- MinIO, ClamAV, manuscript upload, PDF preparation, reader, email.
- Any Razorpay call: no keys, and Razorpay is not reachable from the sandbox. Purchase, resale, gift, reversal, refunds, royalty review and payout are NOT tested end to end.
- Web pages in a browser (build only). Phone, keyboard, contrast.
- Permission audit is partial: per-role and per-owner checks (one user acting on another's ids) not done.

## Next
1. Run start:local on Windows; upgrade the existing database (docs/LOCAL_SETUP.md).
2. Razorpay test-key end-to-end run; finish the permission audit (ownership and roles).
3. Merge the three author book pages, library Gifts tab, admin refunds/disputes/reports screens.
4. UI redesign, dialogs, loading/empty/error/success states. 5. Community. 6. Release.

# Earlier notes (26 Dec 2026, before verification)

Done
- Phase 1: migrations (generated by script from schema.prisma, not by Prisma), seed data, `pnpm start:local`, `.env.example`, docs.
- Phase 2: coin clawback on partial refunds; gift reversal API and admin screen; payouts limited to reviewed royalty; refunds blocked after author payment; duplicate gift keys; per-user rate limits (chat, connect, search, gift, checkout, coupon); terms page.
- Phase 3: sitemap approved; pages moved with redirects, reader dashboard added. Not done: merging the three author book pages, library Gifts tab, disputes/reports screens.
- Phase 4 (first pass): shared pixel-style tokens, buttons, forms, panels, focus and mobile rules, getting-started guides. Not done: individual redesign of homepage, catalogue, book page, reader, wallet, messages; dialogs; full loading/empty/error states; contrast and keyboard testing.
- Phase 5: blocking and unblocking, unread counts, connection-request notification; rate limits on reviews and reports.
- Phase 6: CI applies migrations and checks drift.

Open
- Phase 2: run purchase, resale, gift, refund, payout end to end with Razorpay test keys. Full permission audit of every endpoint. Partial refunds do not return coins the buyer SPENT (full refunds do).
- Rest of Phases 3 and 4.
- Phase 5: profile photo, privacy settings, faster updates.
- Phase 6: error monitoring, alerts, tested backup restore, staging, rollback plan, browser tests, privacy and refund policies, legal review. Checklist written: docs/LAUNCH_CHECKLIST.md.

Decisions taken because they were left blank (owner to confirm)
- New book and gift split: unchanged, Folio 85% / author 15% (FOLIO_SPLIT_NEW_FOLIO_BPS). Looks possibly reversed.
- Forwarding notes on resale: not built. Intended: seller sends a file (nothing on the server).
- Author payout: reviewed royalty only.
- Coin withdrawal: not built, waiting for legal advice.

## Android phase 1 audit (26 Dec 2026)
Archive inspected; no application code changed. See docs/ANDROID_PHASE1_AUDIT.md.

## Android phase 2 — server changes (26 Dec 2026)
- Added Android-only origin exception (no Origin or Cookie), bearer session guard, mobile login using existing auth service, shared login rate-limit route, and public configured release metadata. Added /download page.
- Added unit tests for origin policy, bearer sessions, scoped revocation and release metadata. Tests have NOT been executed: pnpm unavailable in this environment and corepack cannot reach npm registry (EAI_AGAIN). No database migration required.
- Run pnpm typecheck, pnpm --filter @folio/api test, pnpm build after installing dependencies. Integration tests against real Redis/Postgres, cross-user resource authorization and web regression still required. No APK or payment tested.
- Set FOLIO_ANDROID_LATEST_VERSION_CODE, FOLIO_ANDROID_MINIMUM_VERSION_CODE, FOLIO_ANDROID_APK_URL (HTTPS), FOLIO_ANDROID_APK_SHA256 only when a signed APK is ready. Endpoint returns 503 until configured.

## Android phase 3 — foundation (unverified)
- Added Expo Router skeleton, responsive tab/rail navigation, shared theme and UI, SecureStore session, typed auth client, registration/login/reset request and logout. Other tabs are explicit placeholders. No reader, payment, or book content storage implemented yet.
- Expo SDK 58 selected from Expo SDK reference. Dependency versions marked `*` must be aligned with `pnpm --filter @folio/mobile exec expo install --fix` after initial install; regenerate and commit pnpm lockfile. No dependency installation or native build was possible in this environment (registry DNS unavailable). No permanent Android package ID selected; set FOLIO_ANDROID_PACKAGE only after owner approval. No signing key created.
- Configure apps/mobile/.env from .env.example, use PC LAN IP and API /api/v1; ensure API binds to LAN, firewall allows port and email links use reachable website URL. Release URLs require HTTPS. Do not put secrets in EXPO_PUBLIC variables.
- Run pnpm install --no-frozen-lockfile, then mobile expo install --fix, typecheck, API tests, build. Test on physical phone/tablet and verify auth, rotation, offline behavior and web regression. Expo development build required for later native payment integration.
- Phase 3 does not yet implement mandatory startup version enforcement; add before release. Phase 2 tests and runtime remain unverified.
- Follow-up: startup version gate added: optional update prompt and minimum-version block when server returns configured metadata. If version endpoint is unavailable, app continues (offline/unconfigured); reader will still require server. Not device-tested.

## Android Phase 4 — catalogue and library (source implementation)

Added mobile catalogue search, category/language/sort filters and pagination; public book detail, review listing and author/publisher profiles; free claim; account-scoped library status and progress. Public cover art uses catalogue cover endpoint, not author-only cover endpoint. No manuscript assets are fetched. Paid checkout, resale/gifts and reader remain explicitly deferred to phases 5–6. Profiles use the existing API's first 48 results; no server pagination parameters exist for those routes. Review submission is not implemented. No schema changes.

Validation: source inspection and TypeScript syntax transpilation only; no installed workspace dependencies, so full typecheck, tests, build and device testing remain outstanding. Existing Phase 3 dependency versions and lockfile require verification before installation; do not assume SDK compatibility. Run pnpm install --no-frozen-lockfile, then pnpm typecheck, pnpm --filter @folio/api test, pnpm build. Test catalogue filters, paging, profiles, reviews, free claim and library on a phone and tablet. Do not test real payments.

## Android phase 5 — reader source implementation (unverified)

- Library and home open the existing protected reader API. Sessions are closed on blur/background; reopening starts a new session and restores server progress. Asset requests use bearer and reader tokens; no manuscript is intentionally written to SQLite or filesystem. PDF images use expo-image cachePolicy=none; EPUB text is held in component memory. Verify native networking/image caches and app storage on real devices before release.
- Local SQLite stores only user-authored notes, bookmarks and PDF drawing/highlight strokes, keyed by user and publication and sequence. No annotation API calls. PDF wide-landscape spread and zoom buttons are implemented; EPUB has text size and themes. Reader uses screen-capture prevention and visible server watermark; external cameras cannot be prevented.
- Limitations: pinch zoom, swipe page navigation, EPUB text selection/highlighting, annotation navigation, and a page slider are not implemented. Notes require Save note. Reader session expiry/asset errors offer reopening; failed progress saves show a warning but need explicit reopen to retry. Spread is a source-level implementation, not device verified. No offline reading.
- Dependencies added to mobile package; resolve Expo-compatible versions and regenerate lockfile locally before building. No backend or schema changes in this phase.

## Android phase 6 — commerce (partial, unverified)
- Added wallet and order history, resale browse/coupon/list/cancel, paid-book checkout, coin gifts to accepted connections, and library listing controls. Gifts appear in the recipient's library; separate Gifts/Resales library tabs are not implemented. No separate gift history endpoint was found; orders and active listings are available in commerce screens.
- Native Razorpay Standard 3.0.0 and expo-crypto added. Provider amount comes from server, validated as safe integer paise; no secret keys in app. Checkout uses persisted per-user/per-item UUID idempotency keys; refresh orders, wallet and library after each attempt. A callback is not treated as confirmation: verify must return accessGranted. Keys are retained for retries; manual reconciliation is needed if captured but access missing. Do not clear app data or start another purchase while status is uncertain. No automatic recovery/verification after process death; inspect orders and library and contact support if needed. No coin-plus-cash option yet. Gift/listing eligibility and prices are enforced by server.
- Razorpay 3.0.0 advertises new architecture support; exact Expo 58 / RN 0.88 compatibility requires a native build and device test. Use TEST keys only on server. No schema changes. Lockfile not updated; install and align Expo dependencies locally.
- Tested: Node 22 money input unit tests (2 passed). Not tested: full workspace typecheck, API tests, build, native checkout, payment recovery, device integration or web regression; pnpm unavailable in this environment. No actual payment made.
- Run from root in PowerShell: `pnpm install --no-frozen-lockfile`; `pnpm --filter @folio/mobile exec expo install --fix`; `pnpm db:generate`; `pnpm typecheck`; `pnpm --filter @folio/api test`; `pnpm build`. Build native app with `pnpm --filter @folio/mobile exec expo run:android` after Android SDK setup and package name approval. Commit updated lockfile after successful resolution. Test cancel, failure, network loss, process death, captured-without-access, duplicate attempts, gifts and resale with Razorpay TEST keys on phone and tablet. Phase 7 remains messaging, notifications and settings.

## Android phase 7 — social and settings (source-level, unverified)
- Added connections search, requests, accept/remove/block/unblock, chat and user reports, notifications and profile/session settings. Connection list now includes the other member's userId for reporting (additive API response; no migration). Reports use user ID, not connection ID. Chat and notification polling is enabled only on focused, foreground screens. No push service. Notification links are not opened automatically.
- Tested: source inspection only; see response for syntax check. Not tested: full TypeScript, API tests, native builds, device and website regression. No live social actions performed. Needs action: run workspace checks and test with two accounts on phone/tablet, including block/report and session revocation. Phase 6 payment recovery remains incomplete; do not release until verified.
