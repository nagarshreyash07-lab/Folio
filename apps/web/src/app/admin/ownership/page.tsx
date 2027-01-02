'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useDialog } from '@/components/dialog';

type Row = {
  id: string; email: string; title: string; status: string; sourceType: string; grantedAt: string; orderNumber: string | null;
  history: { action: string; reason: string | null; createdAt: string }[];
  devices: { id: string; name: string; platform: string; expiresAt: string; revokedBy: string | null }[];
};
const day = (value: string) => new Date(value).toLocaleDateString('en-IN');

export default function AdminOwnershipPage() {
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [ask, dialog] = useDialog();
  async function search() {
    setError('');
    try { setRows(await apiRequest<Row[]>(`/admin/trust/ownership?q=${encodeURIComponent(query)}`)); }
    catch (e) { setError((e as Error).message); }
  }
  async function block(id: string) {
    const reason = await ask({ title: 'Switch off offline reading on this device?', message: 'It takes effect when the device next renews, within seven days.', input: { label: 'Reason', minLength: 5 } });
    if (reason === null) return;
    await apiRequest(`/admin/trust/devices/${id}/block`, { method: 'POST', body: JSON.stringify({ reason }) }).catch((e: Error) => setError(e.message));
    await search();
  }
  return <main className="dashboard-shell">
    <h1 className="auth-title">Ownership records</h1>
    <form onSubmit={(e) => { e.preventDefault(); void search(); }}>
      <label className="field-label">Full email or part of a title<input className="text-input" value={query} minLength={3} required onChange={(e) => setQuery(e.target.value)} /></label>
      <button type="submit" className="primary">Search</button>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    {rows && !rows.length && <p className="form-note">No records found.</p>}
    {rows?.map((r) => <section className="dashboard-panel" key={r.id}>
      <h2>{r.title}</h2>
      <p>{r.email} · {r.status.toLowerCase()} · {r.sourceType.replaceAll('_', ' ').toLowerCase()} · since {day(r.grantedAt)}{r.orderNumber ? ` · ${r.orderNumber}` : ''}</p>
      {r.history.map((h, i) => <small className="form-note" key={i} style={{ display: 'block' }}>{day(h.createdAt)} · {h.action.replaceAll('_', ' ').toLowerCase()}{h.reason ? ` · ${h.reason}` : ''}</small>)}
      {r.devices.map((d) => <div className="publication-row" key={d.id}>
        <div><strong>{d.name} ({d.platform})</strong><small>{d.revokedBy ? `Off (${d.revokedBy.toLowerCase()})` : `Licensed until ${day(d.expiresAt)}`}</small></div>
        {d.revokedBy !== 'ADMIN' && <button type="button" className="secondary" onClick={() => void block(d.id)}>Switch off</button>}
      </div>)}
    </section>)}
    {dialog}
  </main>;
}
