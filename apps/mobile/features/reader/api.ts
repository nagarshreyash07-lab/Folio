import { apiBase, apiRequest, ApiError, tokenStore } from '../../api/client';
export type ReadingSession = { sessionId: string; accessToken: string; title: string; assetKind: 'PDF_PAGE' | 'EPUB_CHAPTER'; assetCount: number; currentAssetSequence: number; progressBasisPoints: number; watermark: string; expiresAt: string; securityNotice: string };
export type Asset = { kind: 'image'; uri: string } | { kind: 'text'; text: string };
const path = (s: ReadingSession) => `/reader/sessions/${encodeURIComponent(s.sessionId)}`;
const headers = (s: ReadingSession) => ({ 'X-Folio-Reader-Token': s.accessToken });
// Convert bytes in memory only. Never write a manuscript or a URL to storage.
export function base64(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1] ?? 0, c = bytes[i + 2] ?? 0;
    out += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)] + (i + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : '=') + (i + 2 < bytes.length ? alphabet[c & 63] : '=');
  }
  return out;
}
export const readerApi = {
  start: (publicationId: string) => apiRequest<ReadingSession>('/reader/sessions', { method: 'POST', body: JSON.stringify({ publicationId }) }),
  close: (s: ReadingSession) => apiRequest(`${path(s)}`, { method: 'DELETE' }),
  progress: (s: ReadingSession, sequence: number) => apiRequest(`${path(s)}/progress`, { method: 'POST', headers: headers(s), body: JSON.stringify({ assetSequence: sequence, progressBasisPoints: Math.round(sequence * 10000 / s.assetCount) }) }),
  async asset(s: ReadingSession, sequence: number, signal: AbortSignal): Promise<Asset> {
    const token = await tokenStore.get();
    if (!token) throw new ApiError('Sign in again.', 401);
    const r = await fetch(`${apiBase()}${path(s)}/assets/${sequence}`, { signal, credentials: 'omit', cache: 'no-store', headers: { ...headers(s), Authorization: `Bearer ${token}`, 'X-Folio-Client': 'android' } });
    if (!r.ok) throw new ApiError(`Unable to load reading asset (${r.status}).`, r.status);
    const type = r.headers.get('content-type')?.split(';')[0];
    if (type === 'text/plain' && s.assetKind === 'EPUB_CHAPTER') return { kind: 'text', text: await r.text() };
    if (type === 'image/png' && s.assetKind === 'PDF_PAGE') return { kind: 'image', uri: `data:image/png;base64,${base64(new Uint8Array(await r.arrayBuffer()))}` };
    throw new Error('Unexpected protected asset type.');
  },
};
