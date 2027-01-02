'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '@/lib/api';
import OfflineButton from '@/components/offline-button';
import { useDialog } from '@/components/dialog';

type LibraryItem = {
  id: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'REVOKED' | 'TRANSFERRED' | 'EXPIRED';
  sourceType: 'LEGACY' | 'PURCHASE' | 'FREE_CLAIM' | 'ADMIN_GRANT' | 'TRANSFER';
  grantedAt: string;
  expiresAt: string | null;
  accessAvailable: boolean;
  accessReason: string | null;
  publication: {
    id: string; slug: string | null; title: string; subtitle: string | null;
    language: string; priceMinor: string | null; currency: string | null;
    coverUrl: string | null; authorName: string; publishedAt: string | null; versionNumber: number | null;
  };
  progress: { currentAssetSequence: number; progressBasisPoints: number; lastReadAt: string } | null;
  recentBookmarks: Array<{ id: string; assetSequence: number; label: string | null; createdAt: string }>;
};
type HistoryEntry = { id: string; action: string; reason: string | null; createdAt: string; actor: { profile: { displayName: string } | null } | null };

type Filter = 'ALL' | LibraryItem['status'];

const filters: Filter[] = ['ALL', 'ACTIVE', 'SUSPENDED', 'REVOKED', 'EXPIRED', 'TRANSFERRED'];
const label = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

export default function LibraryPage() {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [histories, setHistories] = useState<Record<string, HistoryEntry[]>>({});
  const [historyOpen, setHistoryOpen] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [ask, dialog] = useDialog();
  async function loadLibrary() {
    setLoading(true); setError('');
    try { setItems(await apiRequest<LibraryItem[]>('/library')); }
    catch (err) { setError(err instanceof Error ? err.message : 'Your library could not be loaded.'); }
    finally { setLoading(false); }
  }

  useEffect(() => { void loadLibrary(); }, []);

  const visible = useMemo(() => filter === 'ALL' ? items : items.filter((item) => item.status === filter), [items, filter]);

  async function sell(entitlementId: string) {
    const rupees = await ask({ title: 'Sell this book', message: 'After a sale completes you lose access to this book.', input: { label: 'Asking price in rupees', maxLength: 10 }, confirmLabel: 'List for sale' });
    if (!rupees) return;
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(rupees.trim())) { setError('Enter a price such as 149 or 149.50.'); return; }
    setError(''); setNotice('');
    try {
      await apiRequest('/me/transfers/listings', { method: 'POST', body: JSON.stringify({ entitlementId, priceMinor: String(Math.round(Number(rupees) * 100)) }) });
      setNotice('Listed on the exchange. You keep reading access until a buyer’s payment is confirmed. To pass on your notes, open the book, save the notes file and send it to your buyer.');
    } catch (err) { setError(err instanceof Error ? err.message : 'This book could not be listed.'); }
  }

  async function withdraw(entitlementId: string) {
    setError(''); setNotice('');
    try {
      const mine = await apiRequest<Array<{ id: string; entitlementId: string }>>('/me/transfers/listings');
      const listing = mine.find((row) => row.entitlementId === entitlementId);
      if (!listing) { setNotice('This book has no open listing.'); return; }
      await apiRequest(`/me/transfers/listings/${listing.id}/cancel`, { method: 'POST' });
      setNotice('Listing withdrawn.');
    } catch (err) { setError(err instanceof Error ? err.message : 'The listing could not be withdrawn.'); }
  }

  async function toggleHistory(id: string) {
    const opening = !historyOpen[id];
    setHistoryOpen((current) => ({ ...current, [id]: opening }));
    if (opening && !histories[id]) {
      try {
        const result = await apiRequest<HistoryEntry[]>(`/library/${encodeURIComponent(id)}/history`);
        setHistories((current) => ({ ...current, [id]: result }));
      } catch (err) { setError(err instanceof Error ? err.message : 'Access history could not be loaded.'); }
    }
  }

  if (loading) return <main className="dashboard-shell"><section className="dashboard-intro"><div className="eyebrow">Your collection</div><h1 className="auth-title">Opening your library.</h1><p className="auth-copy">Checking access and synchronising your reading progress.</p></section></main>;

  return <main className="dashboard-shell"><Link className="secondary" href="/me/wallet">Folio Coins wallet</Link>
    <section className="dashboard-intro"><div className="eyebrow">My library</div><h1 className="auth-title">Your reading collection.</h1><p className="auth-copy">Books and reading permissions associated with your account. Access is checked again whenever you open the protected reader.</p></section>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="form-note" role="status">{notice}</p>}
    <div className="library-summary"><div><strong>{items.length}</strong><span>Library records</span></div><div><strong>{items.filter((item) => item.status === 'ACTIVE').length}</strong><span>Active entitlements</span></div><div><strong>{items.filter((item) => item.accessAvailable).length}</strong><span>Ready to read</span></div></div>
    <div className="library-filter" role="group" aria-label="Filter library by entitlement status">
      {filters.map((value) => <button key={value} className={filter === value ? 'selected' : ''} onClick={() => setFilter(value)}>{label(value)}</button>)}
    </div>
    {visible.length === 0 ? <section className="dashboard-panel library-empty"><h2>{items.length ? 'Nothing in this view.' : 'Your library is waiting.'}</h2><p>{items.length ? 'Choose another status filter to view your other access records.' : 'Add free publications to your library or explore new titles. Purchased access will appear here when checkout is available.'}</p><Link className="primary" href="/catalogue">Explore publications</Link></section> : <section className="library-list">
      {visible.map((item) => {
        const cover = item.publication.coverUrl ? `${(process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '')}${item.publication.coverUrl.replace(/^\/api\/v1/, '')}` : null;
        const progress = item.progress ? Math.round(item.progress.progressBasisPoints / 100) : 0;
        return <article className="library-card" key={item.id}>
          <div className="library-cover">{cover ? <img src={cover} alt={`Cover of ${item.publication.title}`} /> : <div className="book-cover-placeholder"><span>FOLIO</span><strong>{item.publication.title}</strong></div>}</div>
          <div className="library-card-main">
            <div className="library-card-heading"><div><span className="eyebrow">{label(item.sourceType)}</span><h2>{item.publication.title}</h2><p>By {item.publication.authorName}</p></div><span className={`status-pill status-${item.status.toLowerCase()}`}>{label(item.status)}</span></div>
            {item.publication.subtitle && <p className="library-subtitle">{item.publication.subtitle}</p>}
            <div className="library-meta"><span>Added {new Date(item.grantedAt).toLocaleDateString()}</span>{item.expiresAt && <span>Expires {new Date(item.expiresAt).toLocaleDateString()}</span>}{item.publication.versionNumber && <span>Edition version {item.publication.versionNumber}</span>}</div>
            {item.progress && <div className="library-progress"><div><span>Reading progress</span><strong>{progress}%</strong></div><div className="reader-progress-track"><span style={{ width: `${progress}%` }} /></div><small>Last read {new Date(item.progress.lastReadAt).toLocaleDateString()}</small></div>}
            {!item.accessAvailable && item.accessReason && <p className="library-access-reason">{item.accessReason}</p>}
            {item.recentBookmarks.length > 0 && <p className="library-bookmarks">Recent bookmarks: {item.recentBookmarks.map((bookmark) => bookmark.label || `Section ${bookmark.assetSequence}`).join(' · ')}</p>}
            <div className="library-actions">{item.accessAvailable && <OfflineButton publicationId={item.publication.id} />}{item.accessAvailable && item.publication.slug ? <Link className="primary" href={`/read/${encodeURIComponent(item.publication.slug)}`}>Continue reading</Link> : <Link className="secondary" href={item.publication.slug ? `/catalogue/${encodeURIComponent(item.publication.slug)}` : '/catalogue'}>View publication</Link>}{item.status === 'ACTIVE' && ['PURCHASE', 'TRANSFER'].includes(item.sourceType) && <><button className="text-button" onClick={() => void sell(item.id)}>Resell</button><button className="text-button" onClick={() => void withdraw(item.id)}>Withdraw listing</button></>}<button className="text-button" onClick={() => void toggleHistory(item.id)}>{historyOpen[item.id] ? 'Hide access history' : 'Access history'}</button></div>
            {historyOpen[item.id] && <div className="library-history">{!histories[item.id] ? <p>Loading history…</p> : (histories[item.id] ?? []).length === 0 ? <p>No history entries are available.</p> : (histories[item.id] ?? []).map((entry) => <div key={entry.id}><strong>{label(entry.action)}</strong><small>{new Date(entry.createdAt).toLocaleString()} · {entry.actor?.profile?.displayName ?? 'System'}</small>{entry.reason && <p>{entry.reason}</p>}</div>)}</div>}
          </div>
        </article>;
      })}
    </section>}
  {dialog}</main>;
}
