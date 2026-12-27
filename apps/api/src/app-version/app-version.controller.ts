import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';

@Controller('app')
export class AppVersionController {
  @Get('version') version() {
    const latestVersionCode = Number(process.env.FOLIO_ANDROID_LATEST_VERSION_CODE);
    const minimumVersionCode = Number(process.env.FOLIO_ANDROID_MINIMUM_VERSION_CODE);
    const apkUrl = process.env.FOLIO_ANDROID_APK_URL;
    const sha256 = process.env.FOLIO_ANDROID_APK_SHA256;
    let url: URL;
    try { url = new URL(apkUrl ?? ''); } catch { throw new ServiceUnavailableException('Android release is not configured.'); }
    if (!Number.isSafeInteger(latestVersionCode) || !Number.isSafeInteger(minimumVersionCode) || minimumVersionCode < 1 || latestVersionCode < minimumVersionCode || url.protocol !== 'https:' || url.username || url.password || !sha256 || !/^[a-fA-F0-9]{64}$/.test(sha256)) {
      throw new ServiceUnavailableException('Android release is not configured.');
    }
    return { latestVersionCode, minimumVersionCode, apkUrl: url.toString(), sha256: sha256.toLowerCase() };
  }
}
