'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import FirstSteps from '@/components/first-steps';
import { apiRequest } from '@/lib/api';

export default function ReaderHome() {
  const [coins, setCoins] = useState<string>('…');
  const [unread, setUnread] = useState<string>('…');

  useEffect(() => {
    apiRequest<{ balanceMinor: string }>('/me/transfers/wallet').then((w) => setCoins(String(Number(w.balanceMinor) / 100))).catch(() => setCoins('Unavailable'));
    apiRequest<{ unread: number }[]>('/me/connections').then((all) => setUnread(String(all.reduce((n, c) => n + c.unread, 0)))).catch(() => setUnread('Unavailable'));
  }, []);

  return <main className="dashboard-shell">
    <h1 className="auth-title">My FOLIO</h1>
    <FirstSteps id="reader" steps={[['/catalogue', 'Find a book'], ['/me/library', 'Read it in your library'], ['/me/messages', 'Connect with other readers']]} />
    <div className="tiles">
      <Link className="tile" href="/me/library"><strong>Library</strong><span>Continue reading</span></Link>
      <Link className="tile" href="/me/wallet"><strong>{coins}</strong><span>Folio Coins</span></Link>
      <Link className="tile" href="/me/messages"><strong>{unread}</strong><span>Unread messages</span></Link>
    </div>
  </main>;
}
