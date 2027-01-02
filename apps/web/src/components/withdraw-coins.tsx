'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useDialog } from './dialog';

type Withdrawal = { id: string; amountMinor: string; upiId: string; status: string; reason: string | null; createdAt: string };
type State = { open: boolean; withdrawableMinor: string; minimumMinor: string; withdrawals: Withdrawal[] };
const coins = (minor: string) => (Number(minor) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export default function WithdrawCoins({ onChange }: { onChange: () => void }) {
  const [state, setState] = useState<State | null>(null);
  const [amount, setAmount] = useState('');
  const [upi, setUpi] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, dialog] = useDialog();
  // Kept until the request succeeds, so a retry cannot withdraw twice.
  const key = useRef({ request: '', value: '' });
  const load = useCallback(() => apiRequest<State>('/me/withdrawals').then(setState).catch((e: Error) => setError(e.message)), []);
  useEffect(() => { void load(); }, [load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await action(); await load(); onChange(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function submit() {
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(amount)) { setError('Enter an amount such as 1000 or 1250.50.'); return; }
    const amountMinor = String(Math.round(Number(amount) * 100));
    if (await ask({ title: `Withdraw ₹${amount}?`, message: `It will be paid to ${upi.trim()} after an administrator reviews it.`, confirmLabel: 'Request withdrawal' }) === null) return;
    const request = `${amountMinor}:${upi.trim()}`;
    if (key.current.request !== request) key.current = { request, value: crypto.randomUUID() };
    await run(async () => {
      await apiRequest('/me/withdrawals', { method: 'POST', body: JSON.stringify({ amountMinor, upiId: upi.trim(), idempotencyKey: key.current.value }) });
      key.current = { request: '', value: '' }; setAmount('');
    });
  }

  if (!state) return error ? <p role="alert">{error}</p> : <p role="status">Loading withdrawals…</p>;
  const pending = state.withdrawals.some((w) => w.status === 'REQUESTED' || w.status === 'APPROVED');
  return <section aria-label="Withdraw coins">
    <h2>Withdraw</h2>
    {!state.open ? <p className="form-note">Coin withdrawals are not open yet. You can still use coins at checkout.</p>
      : pending ? <p className="form-note">You have a withdrawal in progress.</p>
      : <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <p className="form-note">Withdrawable: {coins(state.withdrawableMinor)} coins. Minimum {coins(state.minimumMinor)}. 1 coin = ₹1.</p>
        <label className="field-label">Coins to withdraw<input className="text-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></label>
        <label className="field-label">UPI ID<input className="text-input" value={upi} placeholder="name@bank" onChange={(e) => setUpi(e.target.value)} required /></label>
        <button className="primary" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Request withdrawal'}</button>
      </form>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {state.withdrawals.map((w) => <div className="publication-row" key={w.id}>
      <div><strong>₹{coins(w.amountMinor)} · {w.status.toLowerCase()}</strong><small>{w.upiId} · {new Date(w.createdAt).toLocaleDateString('en-IN')}{w.reason ? ` · ${w.reason}` : ''}</small></div>
      {w.status === 'REQUESTED' && <button className="secondary" type="button" disabled={busy} onClick={() => void run(() => apiRequest(`/me/withdrawals/${w.id}/cancel`, { method: 'POST' }))}>Cancel</button>}
    </div>)}
    {dialog}
  </section>;
}
