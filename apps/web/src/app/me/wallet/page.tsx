'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import WithdrawCoins from '@/components/withdraw-coins';
import styles from '@/app/me/wallet/wallet.module.css';

type Wallet = { balanceMinor: string; entries: Array<{ id: string; amountMinor: string; reason: string; createdAt: string }> };
const coins = (minor: string) => (Number(minor) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export default function WalletPage() {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => { apiRequest<Wallet>('/me/transfers/wallet').then(setWallet).catch((e: Error) => setError(e.message)); }, []);
  useEffect(load, [load]);

  return (
    <main className={styles.page}>
      <h1>Folio Coins</h1>
      {error && <p role="alert">{error}</p>}
      {!error && !wallet && <p role="status">Loading your wallet…</p>}
      {wallet && (
        <>
          <section className={styles.card} aria-label="Coin balance">
            <img className={styles.coin} src="/pixel/coin.svg" alt="" />
            <div>
              <p className={styles.balance}>{coins(wallet.balanceMinor)}</p>
              <p className={styles.muted}>Folio Coins</p>
            </div>
          </section>
          <WithdrawCoins onChange={load} />
          <h2>History</h2>
          {wallet.entries.length === 0 ? (
            <>
              <img className={styles.empty} src="/pixel/empty-chest.svg" alt="" />
              <p className={styles.muted}>No coins yet. Rewards from resale purchases appear here.</p>
            </>
          ) : (
            <ul className={styles.list}>
              {wallet.entries.map((e) => (
                <li key={e.id} className={styles.row}>
                  <span>{e.reason}<br /><small className={styles.muted}>{new Date(e.createdAt).toLocaleDateString('en-IN')}</small></span>
                  <span className={styles.amount}>{Number(e.amountMinor) > 0 ? '+' : ''}{coins(e.amountMinor)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <Link className={styles.link} href="/me/library/resales">Resale history</Link>{' '}
      <Link className={styles.link} href="/me/library">Back to library</Link>
    </main>
  );
}
