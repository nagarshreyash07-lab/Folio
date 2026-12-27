import { apiRequest } from '@/lib/api';

export const dynamic = 'force-dynamic';
type Release = { latestVersionCode: number; minimumVersionCode: number; apkUrl: string; sha256: string };
export default async function DownloadPage() {
  let release: Release | null = null;
  try { release = await apiRequest<Release>('/app/version', { cache: 'no-store' }); } catch { /* Release may not be configured yet. */ }
  return <main className="shell"><section className="hero"><div className="eyebrow">FOLIO for Android</div><h1>Download the app</h1>
    {release ? <><p>Version code: {release.latestVersionCode}</p><p><a className="primary" href={release.apkUrl}>Download APK</a></p><p>SHA-256: <code style={{ overflowWrap: 'anywhere' }}>{release.sha256}</code></p></> : <p>The Android release is not available yet.</p>}
    <h2>Installation</h2><ol><li>Download the APK from this page.</li><li>Allow your browser or file manager to install unknown apps when Android asks.</li><li>Open the APK and follow the installation prompts. Disable that permission afterwards.</li><li>Sign in with your existing FOLIO account.</li></ol><p>Only install APKs from the official FOLIO website. Compare the SHA-256 before installing.</p>
  </section></main>;
}
