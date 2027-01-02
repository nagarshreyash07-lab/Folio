'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSession } from '@/components/session';
import { useDialog } from '@/components/dialog';
import { listBooks, openSection, removeBook, type OfflineBook } from '@/lib/offline';
import { emptyLayer, layerKey, parseLayer, type Layer } from '@/lib/reader-layer';

export default function OfflinePage() {
  const { user } = useSession();
  const [books, setBooks] = useState<OfflineBook[] | null>(null);
  const [open, setOpen] = useState<OfflineBook | null>(null);
  const [error, setError] = useState('');
  const [ask, dialog] = useDialog();
  const load = useCallback(() => listBooks().then(setBooks).catch(() => setError('This browser cannot store books.')), []);
  useEffect(() => {
    void load();
    const changed = () => { void load(); };
    window.addEventListener('folio-offline-changed', changed);
    return () => window.removeEventListener('folio-offline-changed', changed);
  }, [load]);

  // Signed out hides everything. "undefined" means the server cannot be reached, which is the offline case.
  const mine = user === null ? [] : (books ?? []).filter((b) => !user || b.userId === user.id);
  if (open && user !== null) return <OfflineReader book={open} onClose={() => { setOpen(null); void load(); }} />;

  return <main className="dashboard-shell">
    <h1 className="auth-title">Downloads</h1>
    <p className="auth-copy">Saved copies are encrypted and last seven days. They renew when you open FOLIO online.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    {user === null && <p className="form-note">Sign in to see your downloads.</p>}
    {books && !mine.length && user !== null && <p className="form-note">Nothing saved yet. Use “Save offline” in your library.</p>}
    {mine.map((b) => <div className="publication-row" key={b.id}>
      <div><strong>{b.title}</strong><small>{b.stored} of {b.assetCount} saved · renew by {new Date(b.expiresAt).toLocaleDateString('en-IN')}</small></div>
      <div><button type="button" className="primary" onClick={() => setOpen(b)}>Read</button>{' '}
        <button type="button" className="secondary" onClick={async () => { if (await ask({ title: 'Remove this download?', message: b.title, confirmLabel: 'Remove' }) === null) return; await removeBook(b); await load(); }}>Remove</button></div>
    </div>)}
    {dialog}
  </main>;
}

function OfflineReader({ book, onClose }: { book: OfflineBook; onClose: () => void }) {
  const [sequence, setSequence] = useState(1);
  const [page, setPage] = useState<{ text?: string; url?: string }>({});
  const [error, setError] = useState('');
  const key = layerKey(book.userId, book.publicationId);
  const [layer, setLayer] = useState<Layer>(() => { try { return parseLayer(JSON.parse(localStorage.getItem(key) ?? 'null')); } catch { return emptyLayer(); } });
  const update = (next: Layer) => { setLayer(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { setError('Notes could not be saved on this device.'); } };

  useEffect(() => {
    let url = ''; let live = true;
    setPage({}); setError('');
    openSection(book, sequence).then((section) => {
      if (!live) return;
      if (section.image) url = URL.createObjectURL(section.image);
      setPage({ text: section.text, url });
    }).catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [book, sequence]);

  const marked = layer.bookmarks.includes(sequence);
  return <main className="dashboard-shell">
    <div className="offline-bar">
      <button type="button" className="secondary" onClick={onClose}>Close</button>
      <button type="button" className="secondary" disabled={sequence <= 1} onClick={() => setSequence(sequence - 1)}>Previous</button>
      <span>{sequence} / {book.assetCount}</span>
      <button type="button" className="secondary" disabled={sequence >= book.assetCount} onClick={() => setSequence(sequence + 1)}>Next</button>
      <button type="button" className="secondary" aria-pressed={marked} onClick={() => update({ ...layer, bookmarks: marked ? layer.bookmarks.filter((n) => n !== sequence) : [...layer.bookmarks, sequence].sort((a, b) => a - b) })}>{marked ? 'Bookmarked' : 'Bookmark'}</button>
    </div>
    {error ? <p className="form-error" role="alert">{error}</p> : <div className="offline-page" onContextMenu={(e) => e.preventDefault()}>
      {page.url && <img src={page.url} alt={`Page ${sequence}`} draggable={false} />}
      {page.text !== undefined && <div className="offline-text">{page.text}</div>}
      <span className="offline-mark" aria-hidden="true">{book.watermark}</span>
    </div>}
    <label className="field-label">Private note (saved on this device)<textarea className="text-input" rows={3} maxLength={5000} value={layer.notes[sequence] ?? ''} onChange={(e) => update({ ...layer, notes: { ...layer.notes, [sequence]: e.target.value } })} /></label>
  </main>;
}
