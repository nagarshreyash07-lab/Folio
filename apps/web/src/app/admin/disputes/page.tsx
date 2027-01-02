'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useDialog } from '@/components/dialog';

type Row = { id: string; orderNumber: string; orderStatus: string; email: string; reason: string; status: string; resolution: string | null; createdAt: string };

export default function AdminDisputesPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [ask, dialog] = useDialog();
  const load = useCallback(() => apiRequest<Row[]>('/admin/trust/disputes').then(setRows).catch((e: Error) => setError(e.message)), []);
  useEffect(() => { void load(); }, [load]);

  async function decide(row: Row, status: 'RESOLVED' | 'REJECTED') {
    const resolution = await ask({ title: `${status === 'RESOLVED' ? 'Resolve' : 'Reject'} dispute on ${row.orderNumber}`, message: 'The buyer sees this. No money moves; use Refunds for that.', input: { label: 'Reply to the buyer', minLength: 5, maxLength: 1000 } });
    if (resolution === null) return;
    setError('');
    await apiRequest(`/admin/trust/disputes/${row.id}`, { method: 'POST', body: JSON.stringify({ status, resolution }) }).catch((e: Error) => setError(e.message));
    await load();
  }

  return <main className="dashboard-shell">
    <h1 className="auth-title">Disputes</h1>
    {error && <p className="form-error" role="alert">{error}</p>}
    <section className="dashboard-panel">
      {rows && !rows.length && <p className="form-note">No disputes.</p>}
      {rows?.map((r) => <div className="publication-row" key={r.id}>
        <div><strong>{r.orderNumber} · {r.status.toLowerCase()}</strong><small>{r.email} · order {r.orderStatus.toLowerCase()} · {new Date(r.createdAt).toLocaleDateString('en-IN')}</small><p>{r.reason}</p>{r.resolution && <p className="form-note">Reply: {r.resolution}</p>}</div>
        {r.status === 'OPEN' && <div><button type="button" className="primary" onClick={() => void decide(r, 'RESOLVED')}>Resolve</button> <button type="button" className="secondary" onClick={() => void decide(r, 'REJECTED')}>Reject</button></div>}
      </div>)}
    </section>
    {dialog}
  </main>;
}
