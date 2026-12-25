'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '@/lib/api';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');

type PublicationDetail = { id: string; slug: string; title: string };
type ReaderSession = {
  sessionId: string; accessToken: string; title: string; assetKind: 'PDF_PAGE' | 'EPUB_CHAPTER'; assetCount: number;
  currentAssetSequence: number; progressBasisPoints: number; watermark: string; expiresAt: string; securityNotice: string;
};
type ReaderAnnotations = {
  bookmarks: Array<{ id: string; assetSequence: number; label: string | null; createdAt: string }>;
  highlights: Array<{ id: string; assetSequence: number; selectedText: string; color: string }>;
  notes: Array<{ id: string; assetSequence: number; content: string; updatedAt: string }>;
};

export default function ProtectedReaderPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const [session, setSession] = useState<ReaderSession | null>(null);
  const [publication, setPublication] = useState<PublicationDetail | null>(null);
  const [sequence, setSequence] = useState(1);
  const [imageUrl, setImageUrl] = useState('');
  const [chapterText, setChapterText] = useState('');
  const [chapterTitle, setChapterTitle] = useState('');
  const [annotations, setAnnotations] = useState<ReaderAnnotations>({ bookmarks: [], highlights: [], notes: [] });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function openReader() {
      try {
        const book = await apiRequest<PublicationDetail>(`/catalogue/${encodeURIComponent(params.slug)}`);
        if (cancelled) return;
        setPublication(book);
        const opened = await apiRequest<ReaderSession>('/reader/sessions', {
          method: 'POST', body: JSON.stringify({ publicationId: book.id }),
        });
        if (cancelled) {
          void apiRequest(`/reader/sessions/${encodeURIComponent(opened.sessionId)}`, { method: 'DELETE' }).catch(() => undefined);
          return;
        }
        setSession(opened);
        setSequence(opened.currentAssetSequence);
        const saved = await apiRequest<ReaderAnnotations>(`/reader/sessions/${encodeURIComponent(opened.sessionId)}/annotations`, {
          headers: { 'X-Folio-Reader-Token': opened.accessToken },
        });
        if (!cancelled) setAnnotations(saved);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Protected reading could not be started.');
      }
    }
    if (params.slug) void openReader();
    return () => { cancelled = true; };
  }, [params.slug]);

  useEffect(() => {
    if (!session) return;
    const activeSession = session;
    let cancelled = false;
    let objectUrl = '';
    async function loadAsset() {
      setBusy(true); setError(''); setNotice('');
      try {
        const response = await fetch(`${API_BASE}/reader/sessions/${encodeURIComponent(activeSession.sessionId)}/assets/${sequence}`, {
          credentials: 'include', headers: { 'X-Folio-Reader-Token': activeSession.accessToken }, cache: 'no-store',
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(typeof payload?.message === 'string' ? payload.message : `Unable to load reading section (${response.status}).`);
        }
        const type = response.headers.get('content-type') ?? '';
        const rawTitle = response.headers.get('x-folio-asset-title') ?? '';
        const title = rawTitle ? decodeURIComponent(rawTitle) : '';
        if (type.startsWith('image/')) {
          const blob = await response.blob();
          objectUrl = URL.createObjectURL(blob);
          if (!cancelled) { setImageUrl(objectUrl); setChapterText(''); setChapterTitle(title); }
        } else if (type.startsWith('text/plain')) {
          const text = await response.text();
          if (!cancelled) { setChapterText(text); setImageUrl(''); setChapterTitle(title || `Chapter ${sequence}`); }
        } else throw new Error('The reader received an unsupported content format.');
        const progressBasisPoints = Math.min(10000, Math.round((sequence / activeSession.assetCount) * 10000));
        await apiRequest(`/reader/sessions/${encodeURIComponent(activeSession.sessionId)}/progress`, {
          method: 'POST', headers: { 'X-Folio-Reader-Token': activeSession.accessToken },
          body: JSON.stringify({ assetSequence: sequence, progressBasisPoints }),
        });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load this reading section.');
      } finally {
        if (!cancelled) setBusy(false);
      }
    }
    void loadAsset();
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [session, sequence]);

  const progress = useMemo(() => session ? Math.round((sequence / session.assetCount) * 100) : 0, [session, sequence]);

  useEffect(() => {
    if (!session) return;
    return () => {
      void fetch(`${API_BASE}/reader/sessions/${encodeURIComponent(session.sessionId)}`, {
        method: 'DELETE', credentials: 'include', keepalive: true,
      }).catch(() => undefined);
    };
  }, [session]);

  const refreshAnnotations = useCallback(async () => {
    if (!session) return;
    const saved = await apiRequest<ReaderAnnotations>(`/reader/sessions/${encodeURIComponent(session.sessionId)}/annotations`, {
      headers: { 'X-Folio-Reader-Token': session.accessToken },
    });
    setAnnotations(saved);
  }, [session]);

  async function addBookmark() {
    if (!session) return;
    try {
      await apiRequest(`/reader/sessions/${encodeURIComponent(session.sessionId)}/bookmarks`, {
        method: 'POST', headers: { 'X-Folio-Reader-Token': session.accessToken },
        body: JSON.stringify({ assetSequence: sequence, label: chapterTitle || `Section ${sequence}` }),
      });
      await refreshAnnotations(); setNotice('Bookmark saved.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Bookmark could not be saved.'); }
  }

  async function addNote() {
    if (!session || !note.trim()) return;
    try {
      await apiRequest(`/reader/sessions/${encodeURIComponent(session.sessionId)}/notes`, {
        method: 'POST', headers: { 'X-Folio-Reader-Token': session.accessToken },
        body: JSON.stringify({ assetSequence: sequence, content: note.trim() }),
      });
      setNote(''); await refreshAnnotations(); setNotice('Reading note saved.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Note could not be saved.'); }
  }

  async function addHighlight() {
    if (!session || session.assetKind !== 'EPUB_CHAPTER') return;
    const selectedText = window.getSelection()?.toString().trim() ?? '';
    if (!selectedText) { setError('Select a passage in the chapter before saving a highlight.'); return; }
    const startOffset = chapterText.indexOf(selectedText);
    if (startOffset < 0) { setError('The selected passage could not be located in this chapter.'); return; }
    try {
      await apiRequest(`/reader/sessions/${encodeURIComponent(session.sessionId)}/highlights`, {
        method: 'POST', headers: { 'X-Folio-Reader-Token': session.accessToken },
        body: JSON.stringify({ assetSequence: sequence, startOffset, endOffset: startOffset + selectedText.length, selectedText, color: '#f3d6a5' }),
      });
      window.getSelection()?.removeAllRanges(); await refreshAnnotations(); setNotice('Highlight saved.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Highlight could not be saved.'); }
  }

  async function closeReader() {
    if (session) await apiRequest(`/reader/sessions/${encodeURIComponent(session.sessionId)}`, { method: 'DELETE' }).catch(() => undefined);
    router.push(`/catalogue/${encodeURIComponent(params.slug)}`);
  }

  return <main className="reader-shell">
    <header className="reader-topbar">
      <Link className="brand" href="/">FOLIO</Link>
      <div className="reader-top-title"><span>Protected reader</span><strong>{publication?.title ?? 'Opening publication…'}</strong></div>
      <button className="reader-close" onClick={() => void closeReader()}>Close reader</button>
    </header>
    {!session && !error && <section className="reader-status"><div className="eyebrow">FOLIO Reader</div><h1>Preparing your reading space</h1><p>Checking your account, licence and reading entitlement.</p></section>}
    {error && !session && <section className="reader-status"><div className="eyebrow">Access check</div><h1>Reading access unavailable</h1><p className="form-error">{error}</p><p>Protected reading requires an active FOLIO account session and an active entitlement for this publication.</p><div className="actions"><Link className="primary" href="/login">Sign in</Link><Link className="secondary" href={`/catalogue/${params.slug}`}>Back to publication</Link></div></section>}
    {session && <>
      <section className="reader-toolbar">
        <div><small>Reading progress</small><strong>{progress}%</strong></div>
        <div className="reader-progress-track"><span style={{ width: `${progress}%` }}/></div>
        <button className="secondary" onClick={() => void addBookmark()}>Bookmark section</button>
      </section>
      {error && <p className="reader-message reader-error">{error}</p>}
      {notice && <p className="reader-message reader-success">{notice}</p>}
      <section className={`reader-stage ${session.assetKind === 'PDF_PAGE' ? 'reader-pdf' : 'reader-epub'}`}>
        {busy && <div className="reader-loading">Loading protected content…</div>}
        {!busy && imageUrl && <img className="reader-page-image" src={imageUrl} alt={`Page ${sequence} of ${session.title}`} />}
        {!busy && chapterText && <article className="reader-chapter"><h1>{chapterTitle}</h1><div className="reader-chapter-text">{chapterText}</div></article>}
        <div className="reader-watermark" aria-hidden="true">{session.watermark}</div>
      </section>
      <section className="reader-controls">
        <button className="secondary" disabled={sequence <= 1 || busy} onClick={() => setSequence((value) => Math.max(1, value - 1))}>Previous</button>
        <span>Section {sequence} of {session.assetCount}</span>
        <button className="primary" disabled={sequence >= session.assetCount || busy} onClick={() => setSequence((value) => Math.min(session.assetCount, value + 1))}>Next</button>
      </section>
      <section className="reader-tools-grid">
        <div className="dashboard-panel">
          <h2>Reading notes</h2>
          <label className="reader-note-label">Add a note for this section<textarea value={note} onChange={(event) => setNote(event.target.value)} rows={4} maxLength={5000} placeholder="Write a private note…" /></label>
          <div className="reader-actions-row"><button className="primary" disabled={!note.trim()} onClick={() => void addNote()}>Save note</button>{session.assetKind === 'EPUB_CHAPTER' && <button className="secondary" onClick={() => void addHighlight()}>Highlight selection</button>}</div>
          {annotations.bookmarks.length > 0 && <div className="reader-annotation-list"><strong>Bookmarks</strong>{annotations.bookmarks.slice(0, 8).map((item) => <button key={item.id} onClick={() => setSequence(item.assetSequence)}>Section {item.assetSequence} · {item.label || 'Bookmark'}</button>)}</div>}
          {annotations.highlights.length > 0 && <div className="reader-annotation-list"><strong>Highlights</strong>{annotations.highlights.slice(0, 8).map((item) => <p key={item.id}>“{item.selectedText}” <small>· Section {item.assetSequence}</small></p>)}</div>}
          {annotations.notes.length > 0 && <div className="reader-annotation-list"><strong>Saved notes</strong>{annotations.notes.slice(0, 8).map((item) => <p key={item.id}>{item.content} <small>· Section {item.assetSequence}</small></p>)}</div>}
        </div>
        <aside className="dashboard-panel reader-security-panel"><h2>Protected reading</h2><p>{session.securityNotice}</p><p>Content is delivered as private page images or plain-text reading sections. Your access is checked on each request and the original manuscript is not sent to your browser.</p><button className="text-button" onClick={() => void closeReader()}>End reading session</button></aside>
      </section>
    </>}
  </main>;
}
