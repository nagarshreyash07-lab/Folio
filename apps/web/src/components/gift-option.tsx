'use client';

import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useSession } from './session';

type Friend = { id: string; name: string; accepted: boolean };

export default function GiftOption({ publicationId, priceMinor }: { publicationId: string; priceMinor: string }) {
  const { user } = useSession();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [balance, setBalance] = useState('0');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const key = useRef('');

  useEffect(() => {
    if (!user) return;
    apiRequest<Friend[]>('/me/connections').then((all) => setFriends(all.filter((f) => f.accepted))).catch(() => undefined);
    apiRequest<{ balanceMinor: string }>('/me/transfers/wallet').then((w) => setBalance(w.balanceMinor)).catch(() => undefined);
  }, [user, message]);

  if (!user) return null;
  const price = Number(priceMinor) / 100;
  const short = BigInt(balance) < BigInt(priceMinor);

  async function gift() {
    const name = friends.find((f) => f.id === to)?.name;
    if (!window.confirm(`Gift this book to ${name} for ${price} Folio Coins? This cannot be undone.`)) return;
    setBusy(true); setMessage('');
    key.current ||= crypto.randomUUID();
    try {
      await apiRequest('/payments/gifts', { method: 'POST', body: JSON.stringify({ connectionId: to, publicationId, idempotencyKey: key.current }) });
      key.current = ''; setMessage(`Gift sent to ${name}.`);
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }

  return <div className="form-note">
    <strong>Gift this book with Folio Coins</strong>
    {friends.length === 0 ? <p>Add a connection in Messages to send gifts.</p> : <p>
      <select aria-label="Gift recipient" value={to} onChange={(e) => { setTo(e.target.value); key.current = ''; }}>
        <option value="">Choose a connection</option>
        {friends.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>{' '}
      <button type="button" disabled={!to || short || busy} onClick={() => void gift()}>{busy ? 'Sending…' : `Gift for ${price} coins`}</button>
    </p>}
    {short && <p>You have {Number(balance) / 100} coins; this gift needs {price}.</p>}
    {message && <p role="status">{message}</p>}
  </div>;
}
