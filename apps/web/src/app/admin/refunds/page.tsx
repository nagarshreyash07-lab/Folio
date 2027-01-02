'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useDialog } from '@/components/dialog';

type Order = { id: string; orderNumber: string; status: string; needsReview: string | null; email: string; title: string; createdAt: string; remainingMinor: string };
type Pending = { id: string; providerReceipt: string; amountMinor: string; status: string };

function OrderRow({ order, done }: { order: Order; done: (message: string) => void }) {
  const [rupees, setRupees] = useState(String(Number(order.remainingMinor) / 100));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // The same request keeps the same key, so retrying after a network error cannot refund twice.
  const key = useRef({ request: '', value: '' });
  const [ask, dialog] = useDialog();

  async function refund() {
    if (!/^\d+(\.\d{1,2})?$/.test(rupees) || Number(rupees) <= 0) { setError('Enter an amount such as 149 or 149.50.'); return; }
    if (reason.trim().length < 5) { setError('Give a reason of at least 5 characters.'); return; }
    if (await ask({ title: `Refund ₹${rupees} to ${order.email}?`, message: 'This sends money back through Razorpay.', confirmLabel: 'Send refund' }) === null) return;
    const amountMinor = String(Math.round(Number(rupees) * 100));
    const request = `${amountMinor}:${reason.trim()}`;
    if (key.current.request !== request) key.current = { request, value: crypto.randomUUID() };
    setBusy(true); setError('');
    try {
      const r = await apiRequest<{ status: string }>(`/admin/payments/orders/${order.id}/refunds`, { method: 'POST', body: JSON.stringify({ amountMinor, reason: reason.trim(), idempotencyKey: key.current.value }) });
      done(`Refund for ${order.orderNumber}: ${r.status}.`);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return <article className="financial-row">
    <strong>{order.title}</strong>
    <p className="form-note">{order.orderNumber} · {order.email} · {new Date(order.createdAt).toLocaleDateString('en-IN')} · {order.status.replaceAll('_', ' ')} · ₹{Number(order.remainingMinor) / 100} refundable</p>
    {order.needsReview && <p className="form-error">{order.needsReview}</p>}
    <label className="field-label">Amount in ₹<input className="text-input" inputMode="decimal" value={rupees} onChange={(e) => setRupees(e.target.value)} /></label>
    <label className="field-label">Reason<input className="text-input" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="secondary" type="button" disabled={busy} onClick={() => void refund()}>{busy ? 'Refunding…' : 'Refund'}</button>
  {dialog}</article>;
}

export default function RefundsPage() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const [o, f] = await Promise.all([apiRequest<Order[]>('/admin/finance/orders'), apiRequest<{ refunds: Pending[] }>('/admin/finance/reconciliation')]);
      setOrders(o); setPending(f.refunds); setError('');
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function reconcile(id: string) {
    try { await apiRequest(`/admin/finance/refunds/${id}/reconcile`, { method: 'POST' }); setMessage('Refund reconciled.'); await load(); }
    catch (e) { setError((e as Error).message); }
  }

  return <main className="dashboard-shell">
    <section className="dashboard-intro"><h1 className="auth-title">Refunds.</h1></section>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p className="form-success" role="status">{message}</p>}
    {pending.length > 0 && <section className="dashboard-panel"><h2>Not settled yet</h2>{pending.map((r) => <div className="publication-row" key={r.id}><div><strong>{r.providerReceipt}</strong><small>₹{Number(r.amountMinor) / 100} · {r.status}</small></div>{r.status === 'PROCESSED' && <button className="secondary" type="button" onClick={() => void reconcile(r.id)}>Reconcile</button>}</div>)}</section>}
    <section className="dashboard-panel"><h2>Paid orders</h2>
      {orders === null ? (!error && <p role="status">Loading…</p>) : orders.filter((o) => o.remainingMinor !== '0').length === 0 ? <p>Nothing to refund.</p> : orders.filter((o) => o.remainingMinor !== '0').map((o) => <OrderRow key={o.id} order={o} done={(m) => { setMessage(m); void load(); }} />)}
    </section>
  </main>;
}
