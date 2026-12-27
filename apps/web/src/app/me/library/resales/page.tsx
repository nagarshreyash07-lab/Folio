'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import styles from '@/app/me/wallet/wallet.module.css';

type Resale = { id: string; title: string; role: 'Sold' | 'Bought'; amountMinor: string; settledAt: string };

export default function ResalesPage() {
  const [rows, setRows] = useState<Resale[] | null>(null);
  const [error, setError] = useState('');
  const [earnings, setEarnings] = useState<Array<{ status: string; amountMinor: string }>>([]);

  useEffect(() => {
    apiRequest<Array<{ status: string; amountMinor: string }>>('/me/transfers/earnings').then(setEarnings).catch((e: Error) => setError(e.message));
    apiRequest<Resale[]>('/me/transfers/history').then(setRows).catch((e: Error) => setError(e.message));
  }, []);

  return (
    <main className={styles.page}>
      <h1>Resale history</h1>
      {error && <p role="alert">{error}</p>}
      {earnings.length > 0 && (
        <section className={styles.card} aria-label="Seller earnings">
          {earnings.map((e) => (
            <p key={e.status} className={styles.muted}>
              {{ HELD: 'Awaiting payout', PAID: 'Paid out', REVIEW: 'Under review', REVERSED: 'Reversed' }[e.status] ?? e.status}
              <br /><span className={styles.amount}>₹{(Number(e.amountMinor) / 100).toLocaleString('en-IN')}</span>
            </p>
          ))}
        </section>
      )}
      {!error && !rows && <p role="status">Loading…</p>}
      {rows?.length === 0 && <p className={styles.muted}>No completed resales yet.</p>}
      <ul className={styles.list}>
        {rows?.map((r) => (
          <li key={r.id} className={styles.row}>
            <span>{r.title}<br /><small className={styles.muted}>{r.role} on {new Date(r.settledAt).toLocaleDateString('en-IN')}</small></span>
            <span className={styles.amount}>₹{(Number(r.amountMinor) / 100).toLocaleString('en-IN')}</span>
          </li>
        ))}
      </ul>
      <Link className={styles.link} href="/me/wallet">Back to wallet</Link>
    </main>
  );
}
