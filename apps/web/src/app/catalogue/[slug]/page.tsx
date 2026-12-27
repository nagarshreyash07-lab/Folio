'use client';

import Link from 'next/link';
import Script from 'next/script';
import { useRef } from 'react';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import GiftOption from '@/components/gift-option';
import CoinOption from '@/components/coin-option';

declare global {
  interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void }; }
}
type CheckoutPayload = { orderId: string; orderNumber: string; status: string; provider?: string; keyId?: string; providerOrderId?: string; amountMinor?: string; currency?: string; alreadyPaid?: boolean };
type Detail = {
  id: string; slug: string; title: string; subtitle: string | null; description: string | null; language: string;
  isbn: string | null; edition: string | null; publicationDate: string | null; priceMinor: string | null; currency: string | null;
  coverUrl: string | null; publishedAt: string | null; publishedVersion: number | null;
  author: { id: string; displayName: string } | null; publisher: { name: string; slug: string } | null;
  categories: { name: string; slug: string }[]; tags: { name: string; slug: string }[];
};
const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');
export default function PublicationDetailPage() {
  const params = useParams<{ slug: string }>();
  const [claimBusy, setClaimBusy] = useState(false); const [claimMessage, setClaimMessage] = useState(''); const [claimError, setClaimError] = useState('');
  const [book, setBook] = useState<Detail | null>(null); const [error, setError] = useState('');
  const [paymentBusy, setPaymentBusy] = useState(false); const [paymentError, setPaymentError] = useState(''); const [paymentMessage, setPaymentMessage] = useState(''); const [razorpayReady, setRazorpayReady] = useState(false);
  const idempotencyKey = useRef<string | null>(null);
  const coinMinor = useRef<string | undefined>(undefined);
  useEffect(() => { if (params.slug) apiRequest<Detail>(`/catalogue/${encodeURIComponent(params.slug)}`).then(setBook).catch((err) => setError(err instanceof Error ? err.message : 'Publication unavailable.')); }, [params.slug]);
  if (error) return <main className="dashboard-shell"><section className="dashboard-panel detail-error"><h1 className="auth-title">Publication unavailable.</h1><p className="form-error">{error}</p><Link className="primary" href="/catalogue">Return to catalogue</Link></section></main>;
  if (!book) return <main className="dashboard-shell"><p className="form-note">Loading publication…</p></main>;
  async function addToLibrary() {
    if (!book || claimBusy) return;
    setClaimBusy(true); setClaimError(''); setClaimMessage('');
    try {
      await apiRequest(`/library/free/${encodeURIComponent(book.id)}/claim`, { method: 'POST' });
      setClaimMessage('Publication added to your library.');
    } catch (err) { setClaimError(err instanceof Error ? err.message : 'This publication could not be added to your library.'); }
    finally { setClaimBusy(false); }
  }
  async function purchasePublication() {
    if (!book || paymentBusy) return;
    setPaymentBusy(true); setPaymentError(''); setPaymentMessage('');
    try {
      const RazorpayCheckout = window.Razorpay;
      if (!razorpayReady || !RazorpayCheckout) throw new Error('Secure checkout is still loading. Refresh the page and try again.');
      idempotencyKey.current ??= crypto.randomUUID();
      const checkout = await apiRequest<CheckoutPayload>('/payments/checkout', { method: 'POST', body: JSON.stringify({ publicationId: book.id, idempotencyKey: idempotencyKey.current, coinMinor: coinMinor.current }) });
      if (checkout.alreadyPaid || checkout.status === 'PAID') { setPaymentMessage('FOLIO has already recorded payment for this order. Check your library; contact support if reading access is missing.'); setPaymentBusy(false); return; }
      if (!checkout.keyId || !checkout.providerOrderId || !checkout.amountMinor || !checkout.currency) throw new Error('FOLIO did not receive a valid secure checkout session.');
      const checkoutInstance = new RazorpayCheckout({
        key: checkout.keyId, order_id: checkout.providerOrderId, amount: Number(checkout.amountMinor), currency: checkout.currency,
        name: 'FOLIO', description: book.title,
        handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            const result = await apiRequest<{ status: string; accessGranted: boolean; message: string }>(`/payments/orders/${checkout.orderId}/verify`, { method: 'POST', body: JSON.stringify(response) });
            setPaymentMessage(result.message);
            if (result.accessGranted) window.location.assign('/library');
          } catch (verifyError) { setPaymentError(verifyError instanceof Error ? verifyError.message : 'Payment verification is pending. Check My Orders before retrying.'); }
          finally { setPaymentBusy(false); }
        },
        modal: { ondismiss: () => { setPaymentMessage('Checkout was closed. Any payment result will be confirmed by FOLIO before access is granted.'); setPaymentBusy(false); } },
        theme: { color: '#642b3c' },
      });
      checkoutInstance.open();
    } catch (err) { setPaymentError(err instanceof Error ? err.message : 'Secure checkout could not be started.'); setPaymentBusy(false); }
  }
  const cover = book.coverUrl ? `${apiBase}${book.coverUrl.replace(/^\/api\/v1/, '')}` : null;
  const amount = book.priceMinor === null ? null : BigInt(book.priceMinor);
  const price = amount === null ? 'Price unavailable' : amount > 0n ? `${book.currency ?? ''} ${amount / 100n}.${String(amount % 100n).padStart(2, '0')}` : 'Free';
  return <main className="dashboard-shell"><Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" onReady={() => setRazorpayReady(true)} onError={() => setPaymentError('Secure checkout could not be loaded.')} />    <section className="publication-detail">
      <div className="detail-cover">{cover ? <img src={cover} alt={`Cover of ${book.title}`}/> : <div className="book-cover-placeholder"><span>FOLIO</span><strong>{book.title}</strong></div>}</div>
      <div className="detail-content"><div className="eyebrow">Verified publication</div><h1 className="auth-title">{book.title}</h1>{book.subtitle && <p className="detail-subtitle">{book.subtitle}</p>}<p className="detail-author">By <Link href={`/authors/${book.author?.id ?? ''}`}>{book.author?.displayName ?? 'FOLIO Author'}</Link>{book.publisher && <> · Published by <Link href={`/publishers/${book.publisher.slug}`}>{book.publisher.name}</Link></>}</p>
        <div className="detail-taxonomy">{book.categories.map((item) => <span className="pill" key={item.slug}>{item.name}</span>)}</div>
        <div className="detail-price">{price}</div>
        <p className="detail-access-note">This publication has passed FOLIO&apos;s rights-review workflow. Reading access is provided through FOLIO&apos;s protected reader and requires an active entitlement.</p>
        {amount === 0n ? <div className="detail-reader-action"><button className="primary" disabled={claimBusy} onClick={() => void addToLibrary()}>{claimBusy ? 'Adding…' : 'Add to my library'}</button>{claimMessage && <><p className="form-success" role="status">{claimMessage}</p><Link className="secondary" href="/me/library">Open my library</Link></>}{claimError && <p className="form-error" role="alert">{claimError}</p>}</div> : amount !== null && amount > 0n && book.currency === 'INR' ? <div className="detail-reader-action"><GiftOption publicationId={book.id} priceMinor={String(amount)} /><CoinOption onChange={(value) => { coinMinor.current = value; idempotencyKey.current = null; }} /><button className="primary" disabled={paymentBusy || !razorpayReady} onClick={() => void purchasePublication()}>{paymentBusy ? 'Preparing secure checkout…' : !razorpayReady ? 'Loading secure checkout…' : 'Purchase and read'}</button>{paymentError && <p className="form-error" role="alert">{paymentError}</p>}{paymentMessage && <p className="form-note" role="status">{paymentMessage}</p>}<p className="form-note">Checkout is server-priced in INR. FOLIO activates reading access only after independently verifying captured payment.</p><Link href="/me/wallet/orders">View my orders</Link></div> : <p className="form-note">This publication is not currently available for purchase. Pricing must be set in INR before checkout can begin.</p>}
        <div className="detail-facts">{book.language && <div><small>Language</small><strong>{book.language.toUpperCase()}</strong></div>}{book.edition && <div><small>Edition</small><strong>{book.edition}</strong></div>}{book.isbn && <div><small>ISBN</small><strong>{book.isbn}</strong></div>}{book.publicationDate && <div><small>Publication date</small><strong>{new Date(book.publicationDate).toLocaleDateString()}</strong></div>}</div>
      </div>
    </section>
    <section className="dashboard-panel detail-description"><h2>About this publication</h2><p>{book.description || 'The publisher has not added a description yet.'}</p>{book.tags.length > 0 && <div className="detail-tags">{book.tags.map((tag) => <span key={tag.slug}>#{tag.name}</span>)}</div>}</section>
  </main>;
}
