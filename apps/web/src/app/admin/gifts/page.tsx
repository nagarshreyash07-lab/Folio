'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Gift = { id: string; orderNumber: string; status: string; amountMinor: string; createdAt: string; title: string; sender: string };

export default function GiftsPage() {
  const [gifts, setGifts] = useState<Gift[] | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => apiRequest<Gift[]>('/admin/payments/gifts').then(setGifts).catch((e: Error) => { setGifts([]); setError(e.message); }), []);
  useEffect(() => { void load(); }, [load]);

  async function reverse(gift: Gift) {
    const reason = window.prompt(`Reverse the gift of “${gift.title}”? The sender gets the coins back and the recipient loses the book.\nReason (at least 5 characters):`)?.trim();
    if (!reason) return;
    setBusy(gift.id); setError(''); setMessage('');
    try {
      await apiRequest(`/admin/payments/gifts/${gift.id}/reverse`, { method: 'POST', body: JSON.stringify({ reason }) });
      setMessage('Gift reversed.');
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  }

  return <main className="dashboard-shell">
    <section className="dashboard-intro"><h1 className="auth-title">Gifts.</h1></section>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p className="form-success" role="status">{message}</p>}
    <section className="dashboard-panel">
      {gifts === null ? <p>Loading…</p> : gifts.length === 0 ? <p>No gifts yet.</p> : <div className="publication-list">{gifts.map((gift) => <div className="publication-row" key={gift.id}>
        <div><strong>{gift.title}</strong><small>{gift.sender} · {Number(gift.amountMinor) / 100} coins · {new Date(gift.createdAt).toLocaleDateString('en-IN')} · {gift.status === 'REFUNDED' ? 'Reversed' : 'Sent'}</small></div>
        {gift.status === 'PAID' && <button className="secondary" type="button" disabled={busy === gift.id} onClick={() => void reverse(gift)}>Reverse</button>}
      </div>)}</div>}
    </section>
  </main>;
}
