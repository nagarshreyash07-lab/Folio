'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type ReviewReport = { id: string; reviewId: string; reason: string; details: string | null; review: { rating: number; title: string | null; body: string; publication: { title: string } } };
type UserReport = { id: string; reason: string; details: string | null; target: { email: string } };
type Queue = { reviewReports: ReviewReport[]; userReports: UserReport[] };

export default function ReportsPage() {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(() => apiRequest<Queue>('/admin/moderation/queue').then((q) => { setQueue(q); setError(''); }).catch((e: Error) => setError(e.message)), []);
  useEffect(() => { void load(); }, [load]);

  async function act(id: string, path: string, body: Record<string, string>) {
    const reason = (notes[id] ?? '').trim();
    if (reason.length < 5) { setError('Write a note of at least 5 characters first.'); return; }
    setBusy(id);
    try { await apiRequest(path, { method: 'POST', body: JSON.stringify({ ...body, reason }) }); await load(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  }
  const note = (id: string) => <label className="field-label">Note<input className="text-input" maxLength={1000} value={notes[id] ?? ''} onChange={(e) => setNotes({ ...notes, [id]: e.target.value })} /></label>;
  const button = (id: string, label: string, path: string, body: Record<string, string>) => <button className="secondary" type="button" disabled={busy === id} onClick={() => void act(id, path, body)}>{label}</button>;

  return <main className="dashboard-shell">
    <section className="dashboard-intro"><h1 className="auth-title">Reports.</h1></section>
    {error && <p className="form-error" role="alert">{error}</p>}
    {!queue ? (!error && <p role="status">Loading…</p>) : <>
      <section className="dashboard-panel"><h2>Reviews</h2>{queue.reviewReports.length === 0 && <p>No open reports.</p>}{queue.reviewReports.map((r) => <article className="financial-row" key={r.id}>
        <strong>{r.review.publication.title} · {r.review.rating}/5</strong><p>{r.review.title}</p><p>{r.review.body}</p><p className="form-note">Reported: {r.reason}. {r.details}</p>
        {note(r.id)}{button(r.id, 'Hide review', `/admin/moderation/reviews/${r.reviewId}`, { action: 'HIDE' })} {button(r.id, 'Remove review', `/admin/moderation/reviews/${r.reviewId}`, { action: 'REMOVE' })} {button(r.id, 'Keep review', `/admin/moderation/reviews/${r.reviewId}`, { action: 'RESTORE' })}
      </article>)}</section>
      <section className="dashboard-panel"><h2>Users</h2>{queue.userReports.length === 0 && <p>No open reports.</p>}{queue.userReports.map((r) => <article className="financial-row" key={r.id}>
        <strong>{r.target.email}</strong><p className="form-note">Reported: {r.reason}. {r.details}</p>
        {note(r.id)}{button(r.id, 'Mark actioned', `/admin/moderation/user-reports/${r.id}/resolve`, { status: 'ACTIONED' })} {button(r.id, 'Dismiss', `/admin/moderation/user-reports/${r.id}/resolve`, { status: 'DISMISSED' })}
      </article>)}</section>
    </>}
  </main>;
}
