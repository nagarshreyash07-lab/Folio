'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Gift = { orderId: string; title: string; direction: 'SENT' | 'RECEIVED'; name: string; amountMinor: string; reversed: boolean; createdAt: string };

export default function GiftsPage() {
  const [rows, setRows] = useState<Gift[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { setError(''); apiRequest<Gift[]>('/payments/my-gifts').then(setRows).catch((e: Error) => setError(e.message)); }, []);
  useEffect(load, [load]);

  return <main className="dashboard-shell">
    <section className="dashboard-intro"><h1 className="auth-title">Gifts.</h1></section>
    {error && <p className="form-error" role="alert">{error} <button className="text-button" type="button" onClick={load}>Try again</button></p>}
    {!error && <section className="dashboard-panel">
      {rows === null ? <p role="status">Loading…</p> : rows.length === 0 ? <p>No gifts yet. You can gift a book to a connection from its catalogue page.</p> : <div className="publication-list">{rows.map((g) => <div className="publication-row" key={`${g.orderId}-${g.direction}`}>
        <div><strong>{g.title}</strong><small>{g.direction === 'SENT' ? `To ${g.name} · ${Number(g.amountMinor) / 100} coins` : `From ${g.name}`} · {new Date(g.createdAt).toLocaleDateString('en-IN')}</small></div>
        {g.reversed && <span className="status-pill">Reversed</span>}
      </div>)}</div>}
    </section>}
  </main>;
}
