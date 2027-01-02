'use client';

import { useEffect } from 'react';
import { renewAll } from '@/lib/offline';
import { useSession } from './session';

/** Registers the offline shell and renews downloaded copies whenever a signed-in user is online. */
export default function OfflineKeeper() {
  const { user } = useSession();
  const userId = user?.id;
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((r) => r.active?.postMessage('refresh')).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!userId) return;
    const renew = () => { void renewAll(userId).catch(() => undefined); };
    renew();
    window.addEventListener('online', renew);
    return () => window.removeEventListener('online', renew);
  }, [userId]);
  return null;
}
