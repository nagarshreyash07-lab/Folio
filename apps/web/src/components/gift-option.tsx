'use client';

import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useSession } from './session';
import GiftPicker, { type Recipient } from './gift-picker';

declare global {
  interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void }; }
}

type Connection = { id: string; userId: string; accepted: boolean };
type Checkout = { orderId: string; keyId?: string; providerOrderId?: string; amountMinor?: string; currency?: string; alreadyPaid?: boolean; status?: string };

export default function GiftOption({ publicationId, priceMinor }: { publicationId: string; priceMinor: string }) {
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [balance, setBalance] = useState('0');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const key = useRef('');

  useEffect(() => {
    if (!user) return;
    apiRequest<{ balanceMinor: string }>('/me/transfers/wallet').then((wallet) => setBalance(wallet.balanceMinor)).catch(() => undefined);
  }, [user]);

  if (!user) return null;
  const price = BigInt(priceMinor);
  const enoughCoins = BigInt(balance) >= price;

  async function giftWithCoins() {
    if (!recipient || busy) return;
    const connections = await apiRequest<Connection[]>('/me/connections');
    const connection = connections.find((item) => item.accepted && item.userId === recipient.userId);
    if (!connection) throw new Error('Folio Coins gifts require an accepted connection.');
    key.current ||= crypto.randomUUID();
    await apiRequest('/payments/gifts', { method: 'POST', body: JSON.stringify({ connectionId: connection.id, publicationId, idempotencyKey: key.current }) });
  }

  async function giftWithRazorpay() {
    if (!recipient || busy) return;
    key.current ||= crypto.randomUUID();
    const checkout = await apiRequest<Checkout>('/payments/gifts/checkout', {
      method: 'POST',
      body: JSON.stringify({ recipientUserId: recipient.userId, publicationId, idempotencyKey: key.current }),
    });
    if (checkout.alreadyPaid || checkout.status === 'PAID') {
      setMessage('This gift payment was already recorded.');
      return;
    }
    if (!checkout.keyId || !checkout.providerOrderId || !checkout.amountMinor || !checkout.currency) throw new Error('FOLIO did not receive a valid gift checkout session.');
    if (!window.Razorpay) throw new Error('Secure checkout is still loading. Refresh the page and try again.');
    const instance = new window.Razorpay({
      key: checkout.keyId,
      order_id: checkout.providerOrderId,
      amount: Number(checkout.amountMinor),
      currency: checkout.currency,
      name: 'FOLIO',
      description: `Gift for ${recipient.name}`,
      handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
        try {
          const result = await apiRequest<{ status: string; accessGranted: boolean; message: string }>(`/payments/orders/${checkout.orderId}/verify`, { method: 'POST', body: JSON.stringify(response) });
          setMessage(result.message);
        } catch (error) { setMessage(error instanceof Error ? error.message : 'Gift verification is pending.'); }
        finally { setBusy(false); }
      },
      modal: { ondismiss: () => { setBusy(false); setMessage('Gift checkout closed. No gift was delivered until FOLIO verifies captured payment.'); } },
      theme: { color: '#642b3c' },
    });
    instance.open();
  }

  async function send(method: 'coins' | 'razorpay') {
    setBusy(true);
    setMessage('');
    try {
      if (method === 'coins') {
        if (!enoughCoins) throw new Error('This gift requires more Folio Coins than your balance.');
        await giftWithCoins();
        setMessage(`Gift sent to ${recipient?.name}.`);
      } else {
        await giftWithRazorpay();
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'The gift could not be sent.'); }
    finally { if (method === 'coins') setBusy(false); }
  }

  return <div className="form-note">
    <strong>Gift this book</strong>
    <button type="button" className="secondary" disabled={busy} onClick={() => setOpen(true)}>Gift</button>
    {recipient && <p>Recipient: {recipient.name}</p>}
    {recipient && <p>
      <button type="button" disabled={!enoughCoins || busy} onClick={() => void send('coins')}>Pay with Folio Coins</button>{' '}
      <button type="button" className="primary" disabled={busy} onClick={() => void send('razorpay')}>Pay with Razorpay</button>
    </p>}
    {!enoughCoins && recipient && <p>You have {Number(balance) / 100} coins; this gift needs {Number(price) / 100}.</p>}
    {message && <p role="status">{message}</p>}
    {open && <GiftPicker onClose={() => setOpen(false)} onPick={(person) => { setRecipient(person); setOpen(false); key.current = ''; }} />}
  </div>;
}
