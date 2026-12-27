# Android app: run, build, release

**Not release-ready.** No APK has been built or run on a device yet.

## Run on a phone (PowerShell)

```powershell
cd C:\Codingthings\FOLIO
pnpm install --no-frozen-lockfile
pnpm db:generate
pnpm typecheck
pnpm --filter @folio/api test
pnpm --filter @folio/mobile test
pnpm build
pnpm start:local          # leave running
```

Second window. Phone and PC on the same Wi-Fi; `ipconfig` shows the PC's IPv4 address.

```powershell
cd C:\Codingthings\FOLIO\apps\mobile
Copy-Item .env.example .env
notepad .env              # set both URLs to the PC address; set FOLIO_ANDROID_PACKAGE
```

Allow the phone through the firewall (PowerShell as administrator, private networks only):

```powershell
New-NetFirewallRule -DisplayName "FOLIO dev" -Direction Inbound -Protocol TCP -LocalPort 3000,4000,8081 -Action Allow -Profile Private
```

## Build a development APK on your PC

Needs Android Studio (SDK and its bundled JDK) and a phone with USB debugging on. Razorpay does not work in Expo Go.

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
pnpm exec expo run:android --device
```

If the build fails with a "path longer than 260 characters" error, enable Windows long paths or copy the project to a short folder such as `C:\F`.

## Or build in the cloud with EAS (keeps the signing key for you)

```powershell
pnpm dlx eas-cli login
pnpm dlx eas-cli init
pnpm dlx eas-cli build --platform android --profile development
pnpm dlx eas-cli build --platform android --profile preview
pnpm dlx eas-cli build --platform android --profile production
```

EAS does not read your local `.env`. Before building, set `EXPO_PUBLIC_FOLIO_API_URL`, `EXPO_PUBLIC_FOLIO_WEBSITE_URL` and `FOLIO_ANDROID_PACKAGE` with `eas env:create` (or the project page on expo.dev) for each environment.

**Preview and production builds require `https://` URLs.** A LAN address works only in the development build.

## Publish on the website

1. Raise `versionCode` in `apps/mobile/app.config.ts` for every release.
2. Back up the signing key. Losing it means users must uninstall to update.
3. Upload the signed APK over HTTPS and get its hash: `Get-FileHash .\folio.apk -Algorithm SHA256`
4. Set `FOLIO_ANDROID_LATEST_VERSION_CODE`, `FOLIO_ANDROID_MINIMUM_VERSION_CODE`, `FOLIO_ANDROID_APK_URL`, `FOLIO_ANDROID_APK_SHA256` in the server `.env` and restart. `/download` then shows it.

## Android developer verification (checked 27 Dec 2026)

- Enforced since 30 Sep 2026 in Brazil, Indonesia, Singapore and Thailand. Global rollout begins January 2027; Google says it covers all apps on certified devices during 2027. No separate date for India was found.
- It applies to APKs downloaded from your website. Register in the Android Developer Console, then register the package name with the signing key's certificate.
- For public website distribution use a full account (identity verification, US$25 once). The free limited account is for small-scale sharing to a capped number of devices.
- Source: https://developer.android.com/developer-verification/guides and https://developer.android.com/blog/posts/android-developer-verification-2027. Check again before release.

## Test on a device before release

- Sign up, verify email, sign in, buy (test card), read, list, resell, gift, message, block, sign out.
- PDF: pinch, swipe, slider, drawing alignment after zoom, landscape two-page view on a tablet. EPUB: long-press highlight, swipe, text size.
- Payments: cancel; turn the network off after paying; force-stop during checkout, reopen, confirm one charge and access.
- Storage: after reading, inspect app data (`adb shell run-as <package> find . -type f`). Only the notes database and secure storage should hold content; search caches for page images and chapter text.
- Screenshot blocked; TalkBack; largest font size.
