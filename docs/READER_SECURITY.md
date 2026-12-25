# Protected reader security requirements

## Implemented in Phase 7 source

- Original PDF/EPUB manuscripts remain in the private originals bucket and are never returned by reader APIs.
- A separate private reader bucket contains generated PDF page images or EPUB plain-text chapters. The client does not receive source manuscript bytes, object keys, bucket names or storage URLs.
- Publication after explicit licence approval enqueues a durable, version-scoped reader-asset job.
- The worker rechecks the published version, clean original-file state and effective approved worldwide online-reading licence, and verifies the source checksum before deriving assets.
- PDF pages are generated server-side with Poppler; EPUB XHTML is reduced to plain text to remove active/embedded markup.
- Asset rows are committed only after all assets for a processing attempt are present in private storage and the publication/version remains current.
- Each request checks account authentication, account status, authenticated-session status, reader-session token hash, reader-session expiry/revocation, current publication/version/licence pointers, active entitlement, current licence state/right, and asset ownership/version.
- Reader access token hashes are stored; the raw token is returned only once at session creation and remains in browser memory.
- Reader sessions are bound to the current account session, expire after 30 minutes idle and 8 hours absolute, and are limited to three active sessions per user.
- Content responses use no-store/no-cache headers, nosniff, restrictive content security policy, same-site resource policy, and a narrow allowlist of derived content types.
- Reader endpoints are rate limited through Redis.
- Reading progress, bookmarks, highlights and notes are scoped by user, publication and exact publication version.
- Highlights are accepted only for EPUB chapter text and server-verified against the actual derived chapter content and offsets.

## Security limitations

- A normal browser cannot reliably prevent screenshots, screen recording, external-camera photography, memory inspection or every possible form of copying.
- The visible dynamic watermark is currently a browser overlay; it is not burned into image pixels and can be tampered with by a user controlling their browser.
- EPUB is currently served as plain text rather than rich HTML to avoid executing untrusted content; rich layout and offline reading are not included in this phase.
- Image-only PDF pages have no OCR/selectable text, so PDF highlight support is not available yet.
- Source processing depends on Poppler. Worker sandboxing, resource and network isolation, orphan cleanup and operational monitoring must be completed before production use.
- Entitlement/payment creation is deferred to later phases; the reader fails closed when no active entitlement exists.

Never claim that FOLIO prevents all copying. Describe it as controlled, monitored access with meaningful deterrence and creator-rights enforcement.
