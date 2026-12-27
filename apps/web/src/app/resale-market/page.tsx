'use client';

import Link from 'next/link';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import CoinOption from '@/components/coin-option';

type Listing = { id: string; title: string; slug: string | null; priceMinor: string; currency: string; expiresAt: string };
type Checkout = { orderId: string; status: string; keyId?: string; providerOrderId?: string; amountMinor?: string; currency?: string };

const money = (minor: string) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(minor) / 100);

export default function ExchangePage() {
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [busy, setBusy] = useState('');
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [mine, setMine] = useState<{ id: string; couponCode: string }[]>([]);
  useEffect(() => { apiRequest<typeof mine>('/me/transfers/listings').then((r) => setMine(r.filter((m) => m.couponCode))).catch(() => undefined); }, []);
  const keys = useRef<Record<string, string>>({});
  const coinMinor = useRef<string | undefined>(undefined);

  const load = () => apiRequest<Listing[]>('/transfers/listings').then(setListings).catch((err) => { setListings([]); setError(err instanceof Error ? err.message : 'Listings could not be loaded.'); });
  useEffect(() => { void load(); }, []);

  async function buy(listing: Listing) {
    if (busy) return;
    setBusy(listing.id); setError(''); setMessage('');
    try {
      const Razorpay = window.Razorpay;
      if (!ready || !Razorpay) throw new Error('Secure checkout is still loading. Please try again.');
      keys.current[listing.id] ??= crypto.randomUUID();
      const checkout = await apiRequest<Checkout>('/payments/resale-checkout', { method: 'POST', body: JSON.stringify({ listingId: listing.id, idempotencyKey: keys.current[listing.id], coinMinor: coinMinor.current }) });
      if (checkout.status === 'PAID') { setMessage('This order is already paid. Check your library.'); setBusy(''); return; }
      if (!checkout.keyId || !checkout.providerOrderId) throw new Error('A valid checkout session was not received.');
      new Razorpay({
        key: checkout.keyId, order_id: checkout.providerOrderId, amount: Number(checkout.amountMinor), currency: checkout.currency,
        name: 'FOLIO', description: `Resale copy: ${listing.title}`,
        handler: async (response: Record<string, string>) => {
          try {
            const result = await apiRequest<{ accessGranted: boolean; message: string }>(`/payments/orders/${checkout.orderId}/verify`, { method: 'POST', body: JSON.stringify(response) });
            setMessage(result.message);
            if (result.accessGranted) window.location.assign('/library');
          } catch (err) { setError(err instanceof Error ? err.message : 'Verification is pending. Check your orders before paying again.'); }
          finally { setBusy(''); void load(); }
        },
        modal: { ondismiss: () => { setMessage('Checkout closed. The listing stays reserved for you for up to 15 minutes.'); setBusy(''); } },
      }).open();
    } catch (err) { setError(err instanceof Error ? err.message : 'Checkout could not be started.'); setBusy(''); }
  }

  return <main className="dashboard-shell"><aside className="resale-note"><strong>Resale listings</strong><p>These books are offered by readers, not sold new. After payment is confirmed, access moves to your account and the seller loses it.</p><Link className="secondary" href="/catalogue">Browse original editions</Link></aside>
    <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" onReady={() => setReady(true)} onError={() => setError('Secure checkout could not be loaded.')} />
    <section className="dashboard-intro"><div className="eyebrow">Resale market</div><h1 className="auth-title">Resale copies.</h1><p className="auth-copy">Licensed e-books offered by other readers. Ownership moves to you once payment is confirmed.</p></section>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p className="form-note" role="status">{message}</p>}
    <form className="form-note" onSubmit={(e) => { e.preventDefault(); const code = new FormData(e.currentTarget).get('code') as string; setError(''); apiRequest<Listing>(`/me/transfers/coupons/${encodeURIComponent(code.trim())}`).then(buy).catch((err: Error) => setError(err.message)); }}>Have a coupon code? <input name="code" required maxLength={16} /> <button className="primary">Buy with code</button></form>
    {mine.map((m) => <p className="form-note" key={m.id}>Your coupon code to share: <strong>{m.couponCode}</strong></p>)}
    <CoinOption onChange={(value) => { coinMinor.current = value; keys.current = {}; }} />
    {listings === null ? <p className="form-note">Loading listings…</p>
      : listings.length === 0 ? <section className="dashboard-panel library-empty"><h2>No copies are listed.</h2><p>Check back later, or browse the catalogue.</p><Link className="primary" href="/catalogue">Explore publications</Link></section>
      : <section className="library-list">{listings.map((listing) => <article className="dashboard-panel" key={listing.id}>
          <h2>{listing.slug ? <Link href={`/catalogue/${encodeURIComponent(listing.slug)}`}>{listing.title}</Link> : listing.title}</h2>
          <p>{money(listing.priceMinor)} · available until {new Date(listing.expiresAt).toLocaleDateString()}</p>
          <button className="primary" disabled={busy !== ''} onClick={() => void buy(listing)}>{busy === listing.id ? 'Opening checkout…' : 'Buy this copy'}</button>
        </article>)}</section>}
  </main>;
}
