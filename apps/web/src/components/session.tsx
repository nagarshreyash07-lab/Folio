'use client';

import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ApiError, apiRequest } from '@/lib/api';

export type User = { id: string; email: string; roles: string[] };
/** undefined: still checking (or API unreachable). null: signed out. */
type Session = { user: User | null | undefined; refresh: () => Promise<User | null | undefined>; clear: () => void };

const SessionContext = createContext<Session>({ user: undefined, refresh: async () => undefined, clear: () => undefined });
export const useSession = () => useContext(SessionContext);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [user, setUser] = useState<User | null | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      const result = await apiRequest<{ user: User }>('/auth/me');
      setUser(result.user);
      return result.user;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) return undefined;
      setUser(null);
      return null;
    }
  }, []);
  const clear = useCallback(() => setUser(null), []);

  // Re-check on every page change, and when returning to this tab after signing in or out elsewhere.
  useEffect(() => { void refresh(); }, [path, refresh]);
  useEffect(() => {
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  return <SessionContext.Provider value={{ user, refresh, clear }}>{children}</SessionContext.Provider>;
}
