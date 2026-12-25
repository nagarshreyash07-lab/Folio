'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import styles from '../../../../wallet/wallet.module.css';

type Policy = { enabled: boolean; fixedPriceMinor: string | null; minPriceMinor: string; maxPriceMinor: string; authorRoyaltyBps: number };
const paise = (rupees: string) => String(Math.round(Number(rupees) * 100));

export default function ResalePolicyPage() {
  const { publicationId } = useParams<{ publicationId: string }>();
  const [form, setForm] = useState({ enabled: false, min: '', max: '', fixed: '', royalty: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [fees, setFees] = useState<{ fee: number; reward: number } | null>(null);

  useEffect(() => {
    apiRequest<{ policy: Policy | null; platformFeeBps: number | null; buyerRewardBps: number }>(`/me/transfers/policies/${publicationId}`)
      .then(({ policy: p, platformFeeBps, buyerRewardBps }) => {
        if (platformFeeBps !== null) setFees({ fee: platformFeeBps, reward: Math.min(buyerRewardBps, platformFeeBps) });
        if (p) setForm({ enabled: p.enabled, min: String(Number(p.minPriceMinor) / 100), max: String(Number(p.maxPriceMinor) / 100), fixed: p.fixedPriceMinor ? String(Number(p.fixedPriceMinor) / 100) : '', royalty: String(p.authorRoyaltyBps / 100) });
        setLoading(false);
      })
      .catch((e: Error) => setMessage(e.message));
  }, [publicationId]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      const body = { enabled: form.enabled, minPriceMinor: paise(form.min), maxPriceMinor: paise(form.max), authorRoyaltyBps: Math.round(Number(form.royalty) * 100), ...(form.fixed ? { fixedPriceMinor: paise(form.fixed) } : {}) };
      const saved = await apiRequest<{ version: number }>(`/me/transfers/policies/${publicationId}`, { method: 'POST', body: JSON.stringify(body) });
      setMessage(`Saved as version ${saved.version}.`);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const field = (key: 'min' | 'max' | 'fixed' | 'royalty', label: string, required = true) => (
    <label>{label}<br />
      <input type="number" min="0" step="0.01" required={required} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );

  // Preview only; the server calculates the real split.
  const price = Math.round(Number(form.fixed || form.max) * 100);
  const part = (bps: number) => Math.floor((price * bps) / 10_000);
  const royalty = Math.round(Number(form.royalty) * 100);
  const split = fees && price > 0 && royalty >= 0 && royalty + fees.fee < 10_000
    ? [['Seller', price - part(royalty) - part(fees.fee)], ['You (royalty)', part(royalty)], ['FOLIO', part(fees.fee) - part(fees.reward)], ['Buyer reward coins', part(fees.reward)]] as const
    : null;

  return (
    <main className={styles.page}>
      <h1>Resale policy</h1>
      {message && <p role="status">{message}</p>}
      {loading ? (!message && <p role="status">Loading…</p>) : (
        <form className={styles.card} onSubmit={save}>
          <label><input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Allow resale</label>
          {field('min', 'Minimum price (₹)')}
          {field('max', 'Maximum price (₹)')}
          {field('fixed', 'Fixed price (₹, optional)', false)}
          {field('royalty', 'Your royalty (%)')}
          <button className={styles.link} disabled={saving}>{saving ? 'Saving…' : 'Save policy'}</button>
        </form>
      )}
      {!loading && split && (
        <section aria-label="Split preview">
          <h2>Split on a ₹{(price / 100).toLocaleString('en-IN')} resale</h2>
          <ul className={styles.list}>
            {split.map(([who, amount]) => <li key={who} className={styles.row}><span>{who}</span><span className={styles.amount}>₹{(amount / 100).toLocaleString('en-IN')}</span></li>)}
          </ul>
        </section>
      )}
      <Link className={styles.link} href={`/author/publications/${publicationId}`}>Back to book</Link>
    </main>
  );
}
