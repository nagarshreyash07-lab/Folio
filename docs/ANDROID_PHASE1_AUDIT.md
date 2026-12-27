# Android phase 1 audit
Scope: source inspection only; no implementation or runtime verification.
- main.ts enforces Origin on mutations; SessionGuard reads cookie only.
- AuthService uses hashed session tokens, seven-day expiry, revocation; login guard uses route-specific Redis keys, so share login rate-limit bucket across web and mobile.
- Reader endpoints require account session and reader token; 3 active sessions maximum, 30-minute idle expiry. Reader assets have no-store headers; mobile must independently prevent disk caching.
- Reader progress is server-side; personal marks in web reader-layer.ts are local. Preserve that distinction.
- Payments and transfers controllers expose existing checkout, verification, gifts, listings and wallet. No real Razorpay transactions verified in this audit.
- Social controller is in social/social.module.ts; messages endpoint checks membership. No push service established.
- globals.css uses paper #f8f6f1, ink #211d1b, wine #702d3b, line #e8e2d9, rounded panels and Georgia headings; pixel styling should be interpreted from actual CSS.
- No mobile app or shared package found. Workspace uses pnpm 10.6.0, Prisma 6.19.
- Web origin exception must require exact android header, absent Origin and Cookie; preserve webhook exemption. Share rate limit between login endpoints. Bearer authentication must not allow ambiguous cookie fallback.
- Version endpoint and download page missing. Configure fail-closed release metadata; no fabricated APK or hash.
- Existing handoff reports 18 suites / 102 tests passed previously, not rerun here; ownership audit incomplete. Web Gifts tab not implemented per handoff.
- Proposed sequence: server auth + tests + version/download; mobile shell; catalogue/library; protected reader; payments/resale/gifts; social/settings; release/device tests.
- Android developer verification: check official Android Developer Console before launch; initial 2026 rollout limited to participating stores in four countries; global expansion planned 2027. Direct sideloading not covered by initial deadline. https://developer.android.com/developer-verification
Questions: permanent Android package name? production API and website URLs? preferred app icon/branding assets? available test phone/tablet and Razorpay test setup? Do not send secrets.
