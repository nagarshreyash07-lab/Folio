import { AppState } from 'react-native';
import React, { createContext, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { renewAll, wipeOffline } from '../offline/store';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, authApi, onSignedOut, tokenStore, type User } from '../../api/client';
type Session = { user: User | null; loading: boolean; error: string | null; retry: () => Promise<void>; login: (email: string, password: string) => Promise<void>; logout: () => Promise<void> };
const USER_KEY = 'folio.user';
/** Who last signed in here, for opening downloads without a connection. Needs a stored session. */
export async function cachedUserId() { return (await tokenStore.get()) ? SecureStore.getItemAsync(USER_KEY) : null; }
const Context = createContext<Session | null>(null);
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const query = useQueryClient();
  async function restore() {
    setLoading(true); setError(null);
    try {
      if (await tokenStore.get()) setUser((await authApi.me()).user);
      else setUser(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { await tokenStore.clear(); setUser(null); }
      else setError(e instanceof Error ? e.message : 'Unable to restore session.');
    } finally { setLoading(false); }
  }
  useEffect(() => { onSignedOut(() => { void tokenStore.clear(); query.clear(); setUser(null); }); void restore(); }, []);
  useEffect(() => {
    if (!user) return;
    const renew = () => { void renewAll(user.id).catch(() => {}); };
    void SecureStore.setItemAsync(USER_KEY, user.id).then(renew);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') renew(); });
    return () => sub.remove();
  }, [user?.id]);
  async function login(email: string, password: string) {
    const result = await authApi.login(email.trim(), password);
    await tokenStore.set(result.token); query.clear(); setUser(result.user); setError(null);
  }
  async function logout() {
    // Do not claim server revocation when offline. Keep token for retry on failure.
    await authApi.logout(); await wipeOffline().catch(() => {}); await SecureStore.deleteItemAsync(USER_KEY); await tokenStore.clear(); query.clear(); setUser(null);
  }
  return <Context.Provider value={{ user, loading, error, retry: restore, login, logout }}>{children}</Context.Provider>;
}
export function useSession() { const value = useContext(Context); if (!value) throw new Error('SessionProvider missing'); return value; }
