'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useDialog } from '@/components/dialog';
import { useSession } from '@/components/session';

type Row = { id: string; email: string; amountMinor: string; upiId: string; status: string; reason: string | null; externalReference: string | null; createdAt: string };
type Settings = { withdrawSellerCoins: boolean; withdrawBuyerRewardCoins: boolean };

export default function AdminWithdrawalsPage() {
  const { user } = useSession();
  const canSet = !!user?.roles.includes('SUPER_ADMINISTRATOR');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [ask, dialog] = useDialog();
  const load = useCallback(async () => {
    try {
      const [list, current] = await Promise.all([apiRequest<Row[]>('/admin/withdrawals'), apiRequest<Settings>('/admin/coin-settings')]);
      setRows(list); setSettings(current);
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(path: string, body: object, done: string) {
    setError(''); setMessage('');
    try { await apiRequest(path, { method: 'POST', body: JSON.stringify(body) }); setMessage(done); }
    catch (e) { setError((e as Error).message); }
    await load();
  }
  async function toggle(field: keyof Settings, label: string) {
    if (!settings) return;
    const next = { ...settings, [field]: !settings[field] };
    const reason = await ask({ title: `${next[field] ? 'Allow' : 'Stop'} withdrawing ${label}?`, input: { label: 'Reason for the change', minLength: 5 }, confirmLabel: 'Change setting' });
    if (reason !== null) await post('/admin/coin-settings', { withdrawSellerCoins: next.withdrawSellerCoins, withdrawBuyerRewardCoins: next.withdrawBuyerRewardCoins, reason }, 'Setting saved.');
  }
  async function act(row: Row, action: 'approve' | 'reject' | 'paid' | 'failed') {
    const amount = `₹${Number(row.amountMinor) / 100}`;
    const path = `/admin/withdrawals/${row.id}/${action}`;
    if (action === 'approve') { if (await ask({ title: `Approve ${amount} to ${row.email}?`, message: 'No money is sent. Pay it yourself, then record the reference.' }) !== null) await post(path, {}, 'Approved.'); return; }
    if (action === 'paid') {
      const externalReference = await ask({ title: `Record payment of ${amount}`, message: `Only after you have sent it to ${row.upiId}.`, input: { label: 'UPI or bank reference (UTR)', minLength: 4, maxLength: 120 }, confirmLabel: 'Record as paid' });
      if (externalReference !== null) await post(path, { externalReference }, 'Recorded as paid.');
      return;
    }
    const reason = await ask({ title: action === 'reject' ? `Reject ${amount}?` : `Mark ${amount} as failed?`, message: 'The coins go back to the reader, who sees your reason.', input: { label: 'Reason', minLength: 5 } });
    if (reason !== null) await post(path, { reason }, 'Coins returned.');
  }

  return <main className="dashboard-shell">
    <h1 className="auth-title">Coin withdrawals</h1>
    {message && <p className="form-note" role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {settings && <section className="dashboard-panel"><h2>Coin settings</h2>
      <p className="form-note">1 coin = ₹1. Minimum withdrawal 1,000 coins.{canSet ? '' : ' Only a super administrator can change these.'}</p>
      {([['withdrawSellerCoins', 'coins from selling a book'], ['withdrawBuyerRewardCoins', 'resale buyer reward coins']] as const).map(([field, label]) => <div className="publication-row" key={field}>
        <div><strong>Withdraw {label}</strong><small>{settings[field] ? 'Allowed' : 'Not allowed'}</small></div>
        {canSet && <button type="button" className="secondary" onClick={() => void toggle(field, label)}>{settings[field] ? 'Stop' : 'Allow'}</button>}
      </div>)}
    </section>}
    <section className="dashboard-panel"><h2>Requests</h2>
      {rows && !rows.length && <p className="form-note">No withdrawal requests.</p>}
      {rows?.map((r) => <div className="publication-row" key={r.id}>
        <div><strong>₹{Number(r.amountMinor) / 100} · {r.status.toLowerCase()}</strong><small>{r.email} · {r.upiId} · {new Date(r.createdAt).toLocaleDateString('en-IN')}{r.externalReference ? ` · ref ${r.externalReference}` : ''}{r.reason ? ` · ${r.reason}` : ''}</small></div>
        <div>
          {r.status === 'REQUESTED' && <button type="button" className="primary" onClick={() => void act(r, 'approve')}>Approve</button>}
          {r.status === 'APPROVED' && <button type="button" className="primary" onClick={() => void act(r, 'paid')}>Record paid</button>}
          {(r.status === 'REQUESTED' || r.status === 'APPROVED') && <button type="button" className="secondary" onClick={() => void act(r, 'reject')}>Reject</button>}
          {(r.status === 'APPROVED' || r.status === 'PAID') && <button type="button" className="secondary" onClick={() => void act(r, 'failed')}>Payout failed</button>}
        </div>
      </div>)}
    </section>
    {dialog}
  </main>;
}
