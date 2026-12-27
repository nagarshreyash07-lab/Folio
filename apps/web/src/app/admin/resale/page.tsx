'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import styles from '@/app/me/wallet/wallet.module.css';

type Row = { id: string; status: string; amountMinor: string; userId: string; createdAt: string };

export default function AdminResalePage() {
  const [data, setData] = useState<{ listings: Row[]; coins: Row[] } | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ listings: Row[]; coins: Row[] }>('/admin/resale').then(setData).catch((e: Error) => setError(e.message));
  }, []);

  async function remove(id: string, reason: string) {
    setError('');
    try {
      await apiRequest(`/admin/resale/listings/${id}/remove`, { method: 'POST', body: JSON.stringify({ reason }) });
      setData((d) => d && { ...d, listings: d.listings.map((l) => (l.id === id ? { ...l, status: 'CANCELLED' } : l)) });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const table = (title: string, rows: Row[]) => {
    const shown = rows.filter((r) => `${r.status} ${r.userId}`.toLowerCase().includes(search.toLowerCase()));
    return (
      <section>
        <h2>{title}</h2>
        {shown.length === 0 && <p className={styles.muted}>Nothing to show.</p>}
        <ul className={styles.list}>
          {shown.map((r) => (
            <li key={r.id} className={styles.row}>
              <span>{r.status}<br /><small className={styles.muted}>{r.userId} · {new Date(r.createdAt).toLocaleDateString('en-IN')}</small></span>
              {r.status === 'LISTED' && (
                <form onSubmit={(e) => { e.preventDefault(); remove(r.id, String(new FormData(e.currentTarget).get('reason'))); }}>
                  <input name="reason" required minLength={5} maxLength={500} placeholder="Reason" aria-label="Reason for removal" /> <button>Remove</button>
                </form>
              )}
              <span className={styles.amount}>{(Number(r.amountMinor) / 100).toLocaleString('en-IN')}</span>
            </li>
          ))}
        </ul>
      </section>
    );
  };

  return (
    <main className={styles.page}>
      <h1>Resale and coins</h1>
      <label>Filter by status or user ID<br /><input value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      {!error && !data && <p role="status">Loading…</p>}
      {data && <>{table('Listings (₹)', data.listings)}{table('Coin entries', data.coins)}</>}
    </main>
  );
}
