'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useDialog } from '@/components/dialog';

type Row = { authorUserId: string; email?: string; earnedMinor: string; owedMinor: string; awaitingMinor: string; awaitingIds: string[] };
const rupees = (m: string) => `₹${(Number(m) / 100).toLocaleString('en-IN')}`;

export default function PayoutsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const load = useCallback(() => apiRequest<Row[]>('/admin/resale/authors').then(setRows).catch((e: Error) => setError(e.message)), []);
  useEffect(() => { void load(); }, [load]);

  const [ask, dialog] = useDialog();
  async function review(ids: string[]) {
    const reason = await ask({ title: 'Approve royalties for payment', input: { label: 'Review note (what you checked)', minLength: 3 } });
    if (!reason) return;
    setError('');
    try { for (const id of ids) await apiRequest(`/admin/royalties/${id}/payable`, { method: 'POST', body: JSON.stringify({ reason }) }); }
    catch (e) { setError((e as Error).message); }
    await load();
  }

  return <main className="dashboard-shell">
    <section className="dashboard-intro"><h1 className="auth-title">Author payouts.</h1><p className="auth-copy">Pay from your bank first, then record the transfer reference here.</p></section>
    {error && <p className="form-error" role="alert">{error}</p>}
    {rows.map((r) => <section className="dashboard-panel" key={r.authorUserId}>
      <h2>{r.email}</h2><p>Earned {rupees(r.earnedMinor)} · to pay {rupees(r.owedMinor)}</p>
      {r.awaitingIds.length > 0 && <p>{rupees(r.awaitingMinor)} awaits review. <button type="button" onClick={() => void review(r.awaitingIds)}>Mark as reviewed</button></p>}
      {Number(r.owedMinor) > 0 && <form onSubmit={(e) => { e.preventDefault(); const reference = new FormData(e.currentTarget).get('ref') as string; setError(''); apiRequest(`/admin/resale/authors/${r.authorUserId}/paid`, { method: 'POST', body: JSON.stringify({ amountMinor: r.owedMinor, reference }) }).then(load).catch((x: Error) => setError(x.message)); }}>
        <input name="ref" required minLength={4} maxLength={100} placeholder="Bank transfer reference" aria-label="Bank transfer reference" /> <button className="primary">Mark {rupees(r.owedMinor)} paid</button>
      </form>}
    </section>)}
  {dialog}</main>;
}
