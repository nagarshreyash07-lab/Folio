import { ServiceUnavailableException } from '@nestjs/common';
import { AppVersionController } from './app-version.controller';
describe('Android release metadata', () => {
  const original = process.env;
  beforeEach(() => { process.env = { ...original, FOLIO_ANDROID_LATEST_VERSION_CODE: '2', FOLIO_ANDROID_MINIMUM_VERSION_CODE: '1', FOLIO_ANDROID_APK_URL: 'https://example.com/folio.apk', FOLIO_ANDROID_APK_SHA256: 'a'.repeat(64) }; });
  afterEach(() => { process.env = original; });
  it('returns configured metadata', () => expect(new AppVersionController().version()).toEqual({ latestVersionCode: 2, minimumVersionCode: 1, apkUrl: 'https://example.com/folio.apk', sha256: 'a'.repeat(64) }));
  it('fails closed for insecure URLs and invalid versions', () => {
    process.env.FOLIO_ANDROID_APK_URL = 'http://example.com/a.apk';
    expect(() => new AppVersionController().version()).toThrow(ServiceUnavailableException);
    process.env.FOLIO_ANDROID_APK_URL = 'https://example.com/a.apk'; process.env.FOLIO_ANDROID_MINIMUM_VERSION_CODE = '3';
    expect(() => new AppVersionController().version()).toThrow(ServiceUnavailableException);
  });
});
