'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useSession } from '@/components/session';
import { emptyLayer, layerKey, parseLayer, type Layer, type Stroke, type Tool } from '@/lib/reader-layer';
import './reader.css';
import { useDialog } from '@/components/dialog';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');

type PublicationDetail = { id: string; slug: string; title: string };
type ReaderSession = {
  sessionId: string; accessToken: string; title: string; assetKind: 'PDF_PAGE' | 'EPUB_CHAPTER'; assetCount: number;
  currentAssetSequence: number; progressBasisPoints: number; watermark: string; expiresAt: string; securityNotice: string;
};
type View = 'single' | 'spread' | 'book';
type Page = { url?: string; text?: string; title: string };
const TOOLS: Record<Tool, string> = { highlight: '#ffe14d', marker: '#e0457b', pencil: '#33415c' };

export default function ProtectedReaderPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const [session, setSession] = useState<ReaderSession | null>(null);
  const [publication, setPublication] = useState<PublicationDetail | null>(null);
  const { user } = useSession();
  const stage = useRef<HTMLDivElement>(null);
  const [sequence, setSequence] = useState(1);
  const [pages, setPages] = useState<Record<number, Page>>({});
  const [view, setView] = useState<View>('single');
  const [turn, setTurn] = useState<'' | 'next' | 'prev'>('');
  const [full, setFull] = useState(false);
  const [tool, setTool] = useState<Tool | 'erase' | ''>('');
  const [color, setColor] = useState(TOOLS.highlight);
  const [layer, setLayer] = useState<Layer>(emptyLayer);
  const [loadedKey, setLoadedKey] = useState('');
  const [showLayer, setShowLayer] = useState(true);
  const [error, setError] = useState('');
  const [paper, setPaper] = useState('ivory');
  const [zoom, setZoom] = useState(100);
  const [scrub, setScrub] = useState<number | null>(null);
  const swipe = useRef<number | null>(null);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem('folio-reader-look') ?? 'null');
      if (['ivory', 'sepia', 'night'].includes(v?.paper)) setPaper(v.paper);
      if (v?.zoom >= 80 && v?.zoom <= 160) setZoom(v.zoom);
    } catch { /* defaults */ }
  }, []);
  const look = (p: string, z: number) => {
    setPaper(p); setZoom(z);
    try { localStorage.setItem('folio-reader-look', JSON.stringify({ paper: p, zoom: z })); } catch { /* not saved */ }
  };
  const [notice, setNotice] = useState('');
  const [ask, dialog] = useDialog();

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
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Protected reading could not be started.');
      }
    }
    if (params.slug) void openReader();
    return () => { cancelled = true; };
  }, [params.slug]);

  const count = session?.assetCount ?? 1;
  // Spread pairs 1-2, 3-4. Book view shows the cover alone, then 2-3, 4-5.
  const first = view === 'single' ? sequence : view === 'spread' ? sequence - ((sequence - 1) % 2) : sequence === 1 ? 1 : sequence - (sequence % 2);
  const size = view === 'single' || (view === 'book' && first === 1) ? 1 : 2;
  const visible = [first, first + 1].slice(0, size).filter((n) => n <= count);
  const last = visible[visible.length - 1] ?? 1;

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    const urls: string[] = [];
    const base = `${API_BASE}/reader/sessions/${encodeURIComponent(session.sessionId)}`;
    setPages({}); setError('');
    (async () => {
      for (let n = first; n <= last; n++) {
        const res = await fetch(`${base}/assets/${n}`, { credentials: 'include', cache: 'no-store', headers: { 'X-Folio-Reader-Token': session.accessToken } });
        if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.message ?? `Unable to load page ${n}.`);
        const page: Page = { title: decodeURIComponent(res.headers.get('x-folio-asset-title') ?? '') };
        if (res.headers.get('content-type')?.startsWith('image/')) {
          const blob = await res.blob();
          if (cancelled) return;
          urls.push(page.url = URL.createObjectURL(blob));
        } else page.text = await res.text();
        if (!cancelled) setPages((old) => ({ ...old, [n]: page }));
      }
      await apiRequest(`/reader/sessions/${encodeURIComponent(session.sessionId)}/progress`, {
        method: 'POST', headers: { 'X-Folio-Reader-Token': session.accessToken },
        body: JSON.stringify({ assetSequence: last, progressBasisPoints: Math.round((last / session.assetCount) * 10000) }),
      });
    })().catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load this page.'); });
    return () => { cancelled = true; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [session, first, last]);

  const key = user && publication ? layerKey(user.id, publication.id) : '';
  useEffect(() => {
    if (!key) return;
    try { setLayer(parseLayer(JSON.parse(localStorage.getItem(key) ?? 'null'))); setLoadedKey(key); }
    catch { setError('Saved notes could not be read, so changes are not being saved.'); }
  }, [key]);
  useEffect(() => {
    if (!key || loadedKey !== key) return;
    try { localStorage.setItem(key, JSON.stringify(layer)); }
    catch { setError('Browser storage is full or blocked. Your latest marks were not saved.'); }
  }, [layer, key, loadedKey]);

  const go = useCallback((target: number) => {
    const n = Math.min(count, Math.max(1, Math.trunc(target) || 1));
    if (n !== sequence) setTurn(n > sequence ? 'next' : 'prev');
    setSequence(n);
  }, [count, sequence]);
  const next = useCallback(() => { if (last < count) go(last + 1); }, [go, last, count]);
  const prev = useCallback(() => { if (first > 1) go(first - 1); }, [go, first]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'Escape') setFull(false);
    };
    const onFull = () => { if (!document.fullscreenElement) setFull(false); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFull);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onFull); };
  }, [next, prev]);

  // Falls back to a fixed overlay where the Fullscreen API is missing (iPhone).
  function toggleFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (!full) void stage.current?.requestFullscreen?.().catch(() => undefined);
    setFull(!full);
  }

  const setMarks = (n: number, change: (list: Stroke[]) => Stroke[]) =>
    setLayer((l) => ({ ...l, marks: { ...l.marks, [n]: change(l.marks[n] ?? []) } }));

  function draw(n: number, e: React.PointerEvent<SVGSVGElement>) {
    if (!tool || tool === 'erase' || !e.isPrimary) return;
    const svg = e.currentTarget;
    const point = (ev: { clientX: number; clientY: number }) => {
      const r = svg.getBoundingClientRect();
      return [Math.round((ev.clientX - r.left) / r.width * 1000), Math.round((ev.clientY - r.top) / r.height * 1000)];
    };
    const stroke: Stroke = { t: tool, c: color, p: point(e) };
    svg.setPointerCapture(e.pointerId);
    setMarks(n, (list) => [...list, stroke]);
    let current = stroke;
    const move = (ev: PointerEvent) => {
      const before = current;
      const after = current = { ...before, p: [...before.p, ...point(ev)] };
      setMarks(n, (list) => list.map((s) => (s === before ? after : s)));
    };
    const stop = () => { svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', stop); svg.removeEventListener('pointercancel', stop); };
    svg.addEventListener('pointermove', move); svg.addEventListener('pointerup', stop); svg.addEventListener('pointercancel', stop);
  }

  // The notes file carries marks only, never the manuscript.
  function exportLayer() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ book: publication?.id, ...layer })], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `${params.slug}-notes.json` }).click();
    URL.revokeObjectURL(url);
  }
  async function importLayer(file?: File) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data?.book !== publication?.id) throw new Error();
      if (await ask({ title: 'Replace your notes?', message: 'Your current notes on this book are replaced by the ones in this file.', confirmLabel: 'Replace' }) === null) return;
      setLayer(parseLayer(data)); setShowLayer(true); setNotice('Notes added. Use “Show notes” to switch to a fresh copy.');
    } catch { setError('That file is not a notes file for this book.'); }
  }

  useEffect(() => {
    if (!session) return;
    return () => {
      void fetch(`${API_BASE}/reader/sessions/${encodeURIComponent(session.sessionId)}`, {
        method: 'DELETE', credentials: 'include', keepalive: true,
      }).catch(() => undefined);
    };
  }, [session]);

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
      {error && <p className="reader-message reader-error">{error}</p>}
      {notice && <p className="reader-message reader-success">{notice}</p>}
      <div ref={stage} data-paper={paper} data-turn={turn} className={`rd ${full ? 'rd-full' : ''}`}>
        <div className="rd-bar rd-top">
          <details className="rd-menu"><summary>Display</summary><div>
            {(['single', 'spread', 'book'] as View[]).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{{ single: '1 page', spread: '2 pages', book: 'Book' }[v]}</button>)}
            {['ivory', 'sepia', 'night'].map((p) => <button key={p} aria-pressed={paper === p} onClick={() => look(p, zoom)}>{p.charAt(0).toUpperCase() + p.slice(1)}</button>)}
            <label>Page size <input type="range" min={80} max={160} step={10} value={zoom} onChange={(e) => look(paper, Number(e.target.value))} /></label>
          </div></details>
          <details className="rd-menu"><summary>Mark up</summary><div>
            {(Object.keys(TOOLS) as Tool[]).map((t) => <button key={t} aria-pressed={tool === t} onClick={() => { setTool(tool === t ? '' : t); setColor(TOOLS[t]); setShowLayer(true); }}>{{ highlight: 'Highlighter', marker: 'Marker', pencil: 'Pencil' }[t]}</button>)}
            <input type="color" aria-label="Ink colour" value={color} onChange={(e) => setColor(e.target.value)} />
            <button aria-pressed={tool === 'erase'} onClick={() => setTool(tool === 'erase' ? '' : 'erase')}>Eraser</button>
          </div></details>
          <button aria-pressed={layer.bookmarks.includes(sequence)} onClick={() => setLayer((l) => ({ ...l, bookmarks: l.bookmarks.includes(sequence) ? l.bookmarks.filter((n) => n !== sequence) : [...l.bookmarks, sequence].sort((x, y) => x - y) }))}>{layer.bookmarks.includes(sequence) ? 'Bookmarked' : 'Bookmark'}</button>
          <button onClick={toggleFull}>{full ? 'Exit full screen' : 'Full screen'}</button>
        </div>
        <div className={`rd-book rd-${view} ${size === 2 ? 'rd-two' : ''}`} style={{ zoom: zoom / 100 }} onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => { swipe.current = !tool && e.pointerType === 'touch' ? e.clientX : null; }}
          onPointerUp={(e) => { if (swipe.current === null) return; const d = e.clientX - swipe.current; swipe.current = null; if (d < -60) next(); else if (d > 60) prev(); }}>
          {visible.map((n) => <div className="rd-page" key={n}>
            {!pages[n] && <p>Loading page {n}…</p>}
            {pages[n]?.url && <img src={pages[n].url} alt={`Page ${n}`} draggable={false} />}
            {pages[n]?.text !== undefined && <article><h2>{pages[n].title}</h2>{pages[n].text}</article>}
            {pages[n] && <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className={tool ? 'rd-on' : ''} onPointerDown={(e) => draw(n, e)}>
              {showLayer && (layer.marks[n] ?? []).map((s, i) => <polyline key={i} className={`rd-${s.t}`} stroke={s.c} points={s.p.join(' ')} onClick={() => { if (tool === 'erase') setMarks(n, (list) => list.filter((x) => x !== s)); }} />)}
            </svg>}
            <span className="rd-mark" aria-hidden="true">{session.watermark}</span>
          </div>)}
        </div>
        <div className="rd-bar rd-foot">
          <button disabled={first <= 1} onClick={prev}>Previous</button>
          <input type="range" aria-label="Go to page" min={1} max={count} value={scrub ?? sequence} onChange={(e) => setScrub(Number(e.target.value))}
            onPointerUp={() => { if (scrub !== null) go(scrub); setScrub(null); }} onKeyUp={() => { if (scrub !== null) go(scrub); setScrub(null); }} />
          <button disabled={last >= count} onClick={next}>Next</button>
          <span aria-live="polite">{scrub !== null ? `Go to page ${scrub}` : `${visible.length > 1 ? `Pages ${first}–${last}` : `Page ${first}`} of ${count}, ${Math.round((last / count) * 100)}%`}</span>
        </div>
      </div>
      <section className="reader-tools-grid">
        <details className="dashboard-panel">
          <summary>Notes and bookmarks</summary>
          <p>Saved only in this browser. Clearing browser data removes them.</p>
          <label className="reader-note-label">Note for page {sequence}<textarea rows={4} maxLength={5000} disabled={!showLayer} value={showLayer ? layer.notes[sequence] ?? '' : ''} onChange={(e) => setLayer((l) => ({ ...l, notes: { ...l.notes, [sequence]: e.target.value } }))} /></label>
          <div className="rd-bar">{layer.bookmarks.map((n) => <button key={n} onClick={() => go(n)}>Bookmark: p. {n}</button>)}</div>
          <div className="rd-bar">
            <label><input type="checkbox" checked={showLayer} onChange={(e) => setShowLayer(e.target.checked)} /> Show notes on pages</label>
            <button onClick={exportLayer}>Save notes file to pass on</button>
            <label className="rd-file">Add a notes file<input type="file" accept=".json" onChange={(e) => { void importLayer(e.target.files?.[0]); e.target.value = ''; }} /></label>
            <button onClick={async () => { if (await ask({ title: 'Delete your notes?', message: 'All your marks, notes and bookmarks for this book are deleted.', confirmLabel: 'Delete' }) !== null) setLayer(emptyLayer()); }}>Delete notes layer</button>
          </div>
        </details>
        <aside className="dashboard-panel reader-security-panel"><h2>Protected reading</h2><p>{session.securityNotice}</p><button className="text-button" onClick={() => void closeReader()}>End reading session</button></aside>
      </section>
    </>}
  {dialog}</main>;
}
