import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

export type User = { id: string; email: string; roles: string[] };
export type LoginResult = { token: string; expiresAt: string; user: User };
export type MessageResult = { message: string };
const TOKEN_KEY = 'folio.session';
export const tokenStore = {
  get: () => SecureStore.getItemAsync(TOKEN_KEY),
  set: (token: string) => SecureStore.setItemAsync(TOKEN_KEY, token),
  clear: () => SecureStore.deleteItemAsync(TOKEN_KEY),
};
export class ApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly code?: string) { super(message); }
}
function baseUrl(): string {
  const url = Constants.expoConfig?.extra?.apiUrl;
  if (typeof url !== 'string' || !url) throw new Error('Set EXPO_PUBLIC_FOLIO_API_URL before starting the app.');
  if (!__DEV__ && !url.startsWith('https://')) throw new Error('Release builds require an HTTPS API URL.');
  return url.replace(/\/$/, '');
}
export function websiteUrl(path: string): string {
  const url = Constants.expoConfig?.extra?.websiteUrl;
  if (typeof url !== 'string' || !url) throw new Error('Set EXPO_PUBLIC_FOLIO_WEBSITE_URL.');
  if (!__DEV__ && !url.startsWith('https://')) throw new Error('Release builds require an HTTPS website URL.');
  return url.replace(/\/$/, '') + path;
}
let signedOut: (() => void) | null = null;
/** Called only after /auth/me confirms the login itself is no longer valid. */
export function onSignedOut(listener: () => void) { signedOut = listener; }
export async function apiRequest<T>(path: string, options: RequestInit = {}, authenticated = true): Promise<T> {
  const token = authenticated ? await tokenStore.get() : null;
  let response: Response;
  const abort = new AbortController(); const timer = setTimeout(() => abort.abort(), 20_000);
  try {
    response = await fetch(baseUrl() + path, {
      ...options, credentials: 'omit', signal: abort.signal,
      headers: { ...options.headers, 'X-Folio-Client': 'android', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch {
    throw new Error('Cannot reach FOLIO. Check your connection and try again.');
  } finally { clearTimeout(timer); }
  if (response.status === 401 && token && path !== '/auth/me') {
    const me = await fetch(baseUrl() + '/auth/me', { credentials: 'omit', headers: { Authorization: `Bearer ${token}`, 'X-Folio-Client': 'android' } }).catch(() => null);
    if (me?.status === 401) signedOut?.();
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(typeof payload.message === 'string' ? payload.message : Array.isArray(payload.message) ? payload.message.join(' ') : `Request failed (${response.status}).`, response.status, typeof payload.code === 'string' ? payload.code : undefined);
  return payload as T;
}
export const authApi = {
  login: (email: string, password: string) => apiRequest<LoginResult>('/auth/mobile/login', { method: 'POST', body: JSON.stringify({ email, password }) }, false),
  register: (displayName: string, email: string, password: string, acceptTerms: boolean) => apiRequest<MessageResult>('/auth/register', { method: 'POST', body: JSON.stringify({ displayName, email, password, acceptTerms }) }, false),
  forgot: (email: string) => apiRequest<MessageResult>('/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email }) }, false),
  me: () => apiRequest<{ user: User }>('/auth/me'),
  logout: () => apiRequest<MessageResult>('/auth/logout', { method: 'POST' }),
};
export const apiBase = () => baseUrl();
